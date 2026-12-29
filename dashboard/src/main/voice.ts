import type { Connection } from 'home-assistant-js-websocket'
import type { VoiceEvent } from '../shared/types'

export const SAMPLE_RATE = 16_000
/** Keep at most five seconds of 16-bit audio while speech-to-text starts up. */
const MAX_WAITING_BYTES = SAMPLE_RATE * 2 * 5

interface PipelineEvent {
  type: string
  data: any
}

/** One question to an Assist pipeline: microphone in, spoken answer out. */
export class VoiceRun {
  conversationId: string | null = null
  private handler: number | null = null
  private listening = false
  private finished = false
  private closed = false
  private waiting: Uint8Array[] = []
  private waitingBytes = 0
  private unsubscribe: (() => Promise<void>) | null = null

  constructor(
    private readonly connection: Connection,
    private readonly baseUrl: string,
    private readonly emit: (event: VoiceEvent) => void
  ) {}

  async start(pipeline: string | null, conversationId: string | null): Promise<void> {
    try {
      const unsubscribe = await this.connection.subscribeMessage<PipelineEvent>(
        (event) => this.handle(event),
        {
          type: 'assist_pipeline/run',
          start_stage: 'stt',
          end_stage: 'tts',
          input: { sample_rate: SAMPLE_RATE },
          ...(pipeline ? { pipeline } : {}),
          ...(conversationId ? { conversation_id: conversationId } : {})
        },
        // Replaying a half-heard question after a reconnect would be wrong.
        { resubscribe: false }
      )
      if (this.closed) void unsubscribe().catch(() => {})
      else this.unsubscribe = unsubscribe
    } catch (error) {
      this.fail(explain((error as { code?: string })?.code, (error as Error)?.message))
    }
  }

  send(chunk: ArrayBuffer): void {
    if (this.closed || this.finished) return
    const bytes = new Uint8Array(chunk)
    if (this.listening) return this.write(bytes)
    if (this.waitingBytes + bytes.length > MAX_WAITING_BYTES) return
    this.waiting.push(bytes)
    this.waitingBytes += bytes.length
  }

  /** Tells Home Assistant that the person has stopped talking. */
  finish(): void {
    if (this.closed || this.finished) return
    this.finished = true
    if (this.listening) this.write(new Uint8Array())
  }

  cancel(): void {
    this.close()
  }

  fail(message: string): void {
    if (this.closed) return
    this.close()
    this.emit({ type: 'error', message })
  }

  private handle({ type, data }: PipelineEvent): void {
    if (this.closed) return
    switch (type) {
      case 'run-start':
        this.handler = data.runner_data?.stt_binary_handler_id ?? null
        break
      case 'stt-start':
        this.listening = true
        this.emit({ type: 'ready' })
        for (const bytes of this.waiting) this.write(bytes)
        this.waiting = []
        if (this.finished) this.write(new Uint8Array())
        break
      case 'stt-end':
        this.listening = false
        this.finished = true
        this.emit({ type: 'heard', text: String(data.stt_output?.text ?? '').trim() })
        break
      case 'intent-end': {
        const output = data.intent_output
        this.conversationId = output?.conversation_id ?? null
        const text = output?.response?.speech?.plain?.speech
        if (text) this.emit({ type: 'reply', text: String(text) })
        break
      }
      case 'tts-end': {
        const url = data.tts_output?.url
        if (url) this.emit({ type: 'speech', url: new URL(url, this.baseUrl).href })
        break
      }
      case 'error':
        this.fail(explain(data.code, data.message))
        break
      case 'run-end':
        this.close()
        this.emit({ type: 'done' })
        break
    }
  }

  /** Audio frames start with one byte that says which run they belong to. */
  private write(bytes: Uint8Array): void {
    const socket = this.connection.socket
    if (this.handler === null || !socket || socket.readyState !== 1) return
    const frame = new Uint8Array(bytes.length + 1)
    frame[0] = this.handler
    frame.set(bytes, 1)
    socket.send(frame)
  }

  private close(): void {
    if (this.closed) return
    this.closed = true
    this.waiting = []
    // Ending the subscription also stops the run on Home Assistant's side.
    void this.unsubscribe?.().catch(() => {})
  }
}

export function explain(code: string | undefined, message: string | undefined): string {
  switch (code) {
    case 'stt-no-text-recognized':
      return "I didn't catch that. Tap the microphone and try again."
    case 'stt-provider-missing':
    case 'stt-provider-unsupported-metadata':
      return 'This voice assistant has no speech-to-text that works here. Set one up in Home Assistant, under Voice assistants.'
    case 'stt-stream-failed':
      return 'Speech-to-text stopped working. Check it in Home Assistant.'
    case 'tts-not-supported':
    case 'tts-failed':
      return 'The answer is ready, but text-to-speech failed. Check it in Home Assistant.'
    case 'intent-failed':
    case 'intent-not-supported':
      return "The assistant couldn't answer. Check that its conversation agent is running."
    case 'pipeline-not-found':
      return 'That voice assistant no longer exists. Pick another one in Settings.'
    case 'timeout':
      return 'The assistant took too long to answer.'
    default:
      return message ? `Voice failed: ${message}` : 'Voice failed. Try again.'
  }
}
