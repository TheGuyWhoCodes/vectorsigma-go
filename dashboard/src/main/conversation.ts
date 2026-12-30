import type { VoiceEvent } from '../shared/types'
import type { Reply } from './display'
import type { HomeSource } from './homeAssistant'

/** Turns speech into text. Home Assistant does it today. A recognizer on the device itself would fit here too. */
export interface Hearing {
  send(chunk: ArrayBuffer): void
  /** The person has stopped talking. */
  finish(): void
  cancel(): void
}

export interface HearingEvents {
  onReady(): void
  onText(text: string): void
  onError(message: string): void
}

interface Parts {
  home(): HomeSource
  pipeline(): string | null
  /** The display's own commands. Null passes the text on. */
  command(text: string): Promise<Reply | null>
  emit(event: VoiceEvent): void
}

/** One conversation at a time, in three steps: hear it, see whether it's for the display, and otherwise ask the house. */
export class Conversation {
  private hearing: Hearing | null = null
  private stopAnswer: (() => void) | null = null
  /** Counts conversations, so late results of an old one are ignored. */
  private turn = 0

  constructor(private readonly parts: Parts) {}

  start(): void {
    this.cancel()
    const { home, pipeline } = this.parts
    const emit = this.emitter()
    this.hearing = home().listen(pipeline(), {
      onReady: () => emit({ type: 'ready' }),
      onText: this.current((text: string) => void this.answer(text, emit)),
      onError: (message) => emit({ type: 'error', message })
    })
  }

  /** The same, for something typed. */
  ask(text: string): void {
    this.cancel()
    void this.answer(text, this.emitter())
  }

  send(chunk: ArrayBuffer): void {
    this.hearing?.send(chunk)
  }

  finish(): void {
    this.hearing?.finish()
  }

  cancel(): void {
    this.turn++
    this.hearing?.cancel()
    this.hearing = null
    this.stopAnswer?.()
    this.stopAnswer = null
  }

  private async answer(text: string, emit: (event: VoiceEvent) => void): Promise<void> {
    const { home, pipeline, command } = this.parts
    const turn = this.turn
    this.hearing = null
    emit({ type: 'heard', text })
    try {
      const reply = await command(text)
      if (turn !== this.turn) return
      if (!reply) {
        this.stopAnswer = home().ask(text, pipeline(), emit)
        return
      }
      if (!reply.speak || !reply.text) return emit({ type: 'handled', text: reply.text })
      emit({ type: 'reply', text: reply.text })
      // It's on screen already, so having no voice for it is fine.
      const url = await home().speak(reply.text, pipeline()).catch(() => null)
      if (url) emit({ type: 'speech', url })
      emit({ type: 'done' })
    } catch (error) {
      emit({ type: 'error', message: (error as Error).message })
    }
  }

  private emitter() {
    return this.current((event: VoiceEvent) => this.parts.emit(event))
  }

  /** Runs only while this conversation is still the one going on. */
  private current<T>(work: (value: T) => void): (value: T) => void {
    const turn = this.turn
    return (value) => {
      if (turn === this.turn) work(value)
    }
  }
}
