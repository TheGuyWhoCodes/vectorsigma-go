import {
  callService,
  createConnection,
  createLongLivedTokenAuth,
  ERR_INVALID_AUTH,
  subscribeEntities,
  type Connection,
  type HassEntities,
  type HassEntity
} from 'home-assistant-js-websocket'
import type { HomeState, HomeStatus, Light, Pipeline, VoiceEvent } from '../shared/types'
import { VoiceRun } from './voice'

const RETRY_MS = 5_000

export interface HomeSource {
  readonly state: HomeState
  setLight(id: string, change: { on: boolean; brightness?: number }): Promise<void>
  getPipelines(): Promise<Pipeline[]>
  startVoice(pipeline: string | null): Promise<void>
  sendAudio(chunk: ArrayBuffer): void
  finishSpeaking(): void
  cancelVoice(): void
  stop(): void
}

export interface HomeEvents {
  onHome(state: HomeState): void
  onVoice(event: VoiceEvent): void
}

/** The only file that knows how Home Assistant works. */
export class HomeAssistant implements HomeSource {
  state: HomeState = { status: { state: 'connecting' }, lights: [] }
  private connection: Connection | null = null
  private retry: NodeJS.Timeout | undefined
  private stopped = false
  private voice: VoiceRun | null = null
  /** Lets a follow-up question refer to the last one. */
  private conversation: { id: string; at: number } | null = null

  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly events: HomeEvents
  ) {
    void this.connect()
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.retry)
    this.cancelVoice()
    this.connection?.close()
    this.connection = null
  }

  async setLight(id: string, { on, brightness }: { on: boolean; brightness?: number }): Promise<void> {
    if (!/^light\.[a-z0-9_]+$/.test(id)) throw new Error('That is not a light.')
    const data = on && brightness !== undefined ? { brightness_pct: Math.round(brightness) } : undefined
    await callService(this.live(), 'light', on ? 'turn_on' : 'turn_off', data, { entity_id: id })
  }

  async getPipelines(): Promise<Pipeline[]> {
    const { pipelines } = await this.live().sendMessagePromise<{ pipelines: Pipeline[] }>({
      type: 'assist_pipeline/pipeline/list'
    })
    return pipelines.map(({ id, name }) => ({ id, name }))
  }

  async startVoice(pipeline: string | null): Promise<void> {
    this.cancelVoice()
    const recent = this.conversation && Date.now() - this.conversation.at < 2 * 60_000
    const run = new VoiceRun(this.live(), this.url, (event) => {
      if (this.voice !== run) return
      if (event.type === 'done' || event.type === 'error') {
        this.voice = null
        this.conversation = run.conversationId ? { id: run.conversationId, at: Date.now() } : null
      }
      this.events.onVoice(event)
    })
    this.voice = run
    await run.start(pipeline, recent ? this.conversation!.id : null)
  }

  sendAudio(chunk: ArrayBuffer): void {
    this.voice?.send(chunk)
  }

  finishSpeaking(): void {
    this.voice?.finish()
  }

  cancelVoice(): void {
    this.voice?.cancel()
    this.voice = null
  }

  private live(): Connection {
    if (!this.connection || this.state.status.state !== 'connected') {
      throw new Error("Home Assistant isn't connected.")
    }
    return this.connection
  }

  private async connect(): Promise<void> {
    try {
      const connection = await createConnection({
        auth: createLongLivedTokenAuth(this.url, this.token),
        setupRetry: 0
      })
      if (this.stopped) return connection.close()

      this.connection = connection
      connection.addEventListener('ready', () => this.update({ state: 'connected' }))
      connection.addEventListener('disconnected', () => {
        if (this.stopped) return
        this.voice?.fail('The connection to Home Assistant dropped.')
        this.update({ state: 'connecting' })
      })
      connection.addEventListener('reconnect-error', () => this.update(REJECTED))
      subscribeEntities(connection, (entities) => {
        this.state = { ...this.state, lights: toLights(entities) }
        this.publish()
      })
      this.update({ state: 'connected' })
    } catch (error) {
      if (this.stopped) return
      // Retrying a refused token would only get this computer banned.
      if (error === ERR_INVALID_AUTH) return this.update(REJECTED)
      this.update({ state: 'error', message: `Can't reach Home Assistant at ${this.url}. Trying again.` })
      this.retry = setTimeout(() => void this.connect(), RETRY_MS)
    }
  }

  private update(status: HomeStatus): void {
    this.state = { ...this.state, status }
    this.publish()
  }

  private publish(): void {
    if (!this.stopped) this.events.onHome(this.state)
  }
}

const REJECTED: HomeStatus = {
  state: 'error',
  message: 'Home Assistant refused the access token. Create a new one and save it in Settings.'
}

export function toLights(entities: HassEntities): Light[] {
  return Object.values(entities)
    .filter((entity) => entity.entity_id.startsWith('light.'))
    .map(toLight)
    .sort((a, b) => a.name.localeCompare(b.name))
}

function toLight({ entity_id, state, attributes }: HassEntity): Light {
  const on = state === 'on'
  const modes: string[] = attributes.supported_color_modes ?? []
  const level = typeof attributes.brightness === 'number' ? attributes.brightness : null
  const dimmable = modes.some((mode) => mode !== 'onoff' && mode !== 'unknown')
  const rgb: unknown = attributes.rgb_color
  return {
    id: entity_id,
    name: attributes.friendly_name ?? entity_id.slice('light.'.length).replaceAll('_', ' '),
    on,
    // A light that's on is never shown as 0%.
    brightness: on ? (level === null ? 100 : Math.max(1, Math.round((level / 255) * 100))) : 0,
    dimmable,
    available: state !== 'unavailable' && state !== 'unknown',
    ...(on && Array.isArray(rgb) && rgb.length === 3 ? { color: `rgb(${rgb.map(Number).join(' ')})` } : {})
  }
}
