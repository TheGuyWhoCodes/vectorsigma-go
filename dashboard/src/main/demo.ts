import type { HomeState, Light, Pipeline } from '../shared/types'
import type { HomeEvents, HomeSource } from './homeAssistant'

const light = (id: string, name: string, brightness: number, dimmable = true): Light => ({
  id: `light.${id}`,
  name,
  on: brightness > 0,
  brightness,
  dimmable,
  available: true
})

/** Pretend lights, so the screen can be tried before Home Assistant is set up. */
export class DemoHome implements HomeSource {
  state: HomeState = {
    status: { state: 'demo' },
    lights: [
      light('kitchen', 'Kitchen', 80),
      light('counter', 'Under cabinet', 35),
      light('living_room', 'Living room', 0),
      light('desk', 'Desk lamp', 55),
      light('porch', 'Porch', 0, false)
    ]
  }

  constructor(private readonly events: HomeEvents) {
    events.onHome(this.state)
  }

  async setLight(id: string, { on, brightness }: { on: boolean; brightness?: number }): Promise<void> {
    this.state = {
      ...this.state,
      lights: this.state.lights.map((l) =>
        l.id === id ? { ...l, on, brightness: on ? (brightness ?? (l.brightness || 100)) : 0 } : l
      )
    }
    this.events.onHome(this.state)
  }

  async getPipelines(): Promise<Pipeline[]> {
    return []
  }

  /** The microphone still works here, so permission and level can be checked. */
  async startVoice(): Promise<void> {
    this.events.onVoice({ type: 'ready' })
  }

  sendAudio(): void {}

  finishSpeaking(): void {
    this.events.onVoice({
      type: 'error',
      message: 'Your microphone works. Connect Home Assistant in Settings to get answers.'
    })
  }

  cancelVoice(): void {}
  stop(): void {}
}
