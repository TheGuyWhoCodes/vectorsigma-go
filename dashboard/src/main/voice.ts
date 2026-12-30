import type { Connection } from 'home-assistant-js-websocket'
import type { Hearing, HearingEvents } from './conversation'

export const SAMPLE_RATE = 16_000
/** Keep at most five seconds of 16-bit audio while speech-to-text starts up. */
const MAX_WAITING_BYTES = SAMPLE_RATE * 2 * 5

interface PipelineEvent {
  type: string
  data: any
}

/** One run of an Assist pipeline, from any stage to any other. */
export class PipelineRun {
  closed = false
  private unsubscribe: (() => Promise<void>) | null = null

  constructor(
    readonly connection: Connection,
    request: Record<string, unknown>,
    private readonly events: {
      onEvent(type: string, data: any): void
      /** With a problem written for people, or null when all went well. Not called after cancel. */
      onEnd(problem: string | null): void
    }
  ) {
    void this.start(request)
  }

  cancel(): void {
    if (this.closed) return
    this.closed = true
    // Ending the subscription also stops the run on Home Assistant's side.
    void this.unsubscribe?.().catch(() => {})
  }

  fail(problem: string): void {
    this.end(problem)
  }

  private async start(request: Record<string, unknown>): Promise<void> {
    try {
      const unsubscribe = await this.connection.subscribeMessage<PipelineEvent>(
        ({ type, data }) => {
          if (this.closed) return
          if (type === 'error') this.end(explain(data.code, data.message))
          else if (type === 'run-end') this.end(null)
          else this.events.onEvent(type, data)
        },
        { type: 'assist_pipeline/run', ...request },
        // Replaying a half-heard question after a reconnect would be wrong.
        { resubscribe: false }
      )
      if (this.closed) void unsubscribe().catch(() => {})
      else this.unsubscribe = unsubscribe
    } catch (error) {
      this.end(explain((error as { code?: string })?.code, (error as Error)?.message))
    }
  }

  private end(problem: string | null): void {
    if (this.closed) return
    this.cancel()
    this.events.onEnd(problem)
  }
}

/** Microphone audio in, text out, using the pipeline's speech-to-text and nothing else. */
export class HomeHearing implements Hearing {
  private readonly run: PipelineRun
  private handler: number | null = null
  private listening = false
  private finished = false
  private waiting: Uint8Array[] = []
  private waitingBytes = 0

  constructor(
    begin: (request: Record<string, unknown>, events: ConstructorParameters<typeof PipelineRun>[2]) => PipelineRun,
    events: HearingEvents
  ) {
    let text = ''
    this.run = begin(
      { start_stage: 'stt', end_stage: 'stt', input: { sample_rate: SAMPLE_RATE } },
      {
        onEvent: (type, data) => {
          if (type === 'run-start') this.handler = data.runner_data?.stt_binary_handler_id ?? null
          else if (type === 'stt-start') {
            this.listening = true
            events.onReady()
            for (const bytes of this.waiting) this.write(bytes)
            this.waiting = []
            if (this.finished) this.write(new Uint8Array())
          } else if (type === 'stt-end') {
            this.listening = false
            this.finished = true
            text = String(data.stt_output?.text ?? '').trim()
          }
        },
        onEnd: (problem) => (text ? events.onText(text) : events.onError(problem ?? explain('stt-no-text-recognized', '')))
      }
    )
  }

  send(chunk: ArrayBuffer): void {
    if (this.finished) return
    const bytes = new Uint8Array(chunk)
    if (this.listening) return this.write(bytes)
    if (this.waitingBytes + bytes.length > MAX_WAITING_BYTES) return
    this.waiting.push(bytes)
    this.waitingBytes += bytes.length
  }

  finish(): void {
    if (this.finished) return
    this.finished = true
    if (this.listening) this.write(new Uint8Array())
  }

  cancel(): void {
    this.finished = true
    this.waiting = []
    this.run.cancel()
  }

  /** Audio frames start with one byte that says which run they belong to. */
  private write(bytes: Uint8Array): void {
    const { socket } = this.run.connection
    if (this.handler === null || !socket || socket.readyState !== 1) return
    const frame = new Uint8Array(bytes.length + 1)
    frame[0] = this.handler
    frame.set(bytes, 1)
    socket.send(frame)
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
