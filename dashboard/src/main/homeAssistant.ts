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
import type { Hearing, HearingEvents } from './conversation'
import { HomeHearing, PipelineRun } from './voice'

const RETRY_MS = 5_000

export interface HomeSource {
  readonly state: HomeState
  setLight(id: string, change: { on: boolean; brightness?: number }): Promise<void>
  getPipelines(): Promise<Pipeline[]>
  listen(pipeline: string | null, events: HearingEvents): Hearing
  /** Answers with a reply, perhaps speech, and then done or an error. Returns how to stop it. */
  ask(text: string, pipeline: string | null, emit: (event: VoiceEvent) => void): () => void
  /** The address of a recording of these words, or null when there's no voice to say them. */
  speak(text: string, pipeline: string | null): Promise<string | null>
  stop(): void
}

export interface HomeEvents {
  onHome(state: HomeState): void
}

/** The only file that knows how Home Assistant works. */
export class HomeAssistant implements HomeSource {
  state: HomeState = { status: { state: 'connecting' }, lights: [] }
  private connection: Connection | null = null
  private retry: NodeJS.Timeout | undefined
  private stopped = false
  private readonly runs = new Set<PipelineRun>()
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
    this.failRuns('The connection to Home Assistant changed. Try again.')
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

  listen(pipeline: string | null, events: HearingEvents): Hearing {
    this.live()
    return new HomeHearing((request, runEvents) => this.run(pipeline, request, runEvents), events)
  }

  ask(text: string, pipeline: string | null, emit: (event: VoiceEvent) => void): () => void {
    const recent = this.conversation && Date.now() - this.conversation.at < 2 * 60_000
    let replied = false
    const run = this.run(
      pipeline,
      {
        start_stage: 'intent',
        end_stage: 'tts',
        input: { text },
        ...(recent ? { conversation_id: this.conversation!.id } : {})
      },
      {
        onEvent: (type, data) => {
          if (type === 'intent-end') {
            const { conversation_id: id, response } = data.intent_output ?? {}
            this.conversation = id ? { id, at: Date.now() } : null
            const reply = response?.speech?.plain?.speech
            replied = !!reply
            if (reply) emit({ type: 'reply', text: String(reply) })
          } else if (type === 'tts-end' && data.tts_output?.url) {
            emit({ type: 'speech', url: this.absolute(data.tts_output.url) })
          }
        },
        onEnd: (problem) => {
          // An answer that can be read beats an error about not hearing it.
          if (problem && replied) console.error(problem)
          emit(problem && !replied ? { type: 'error', message: problem } : { type: 'done' })
        }
      }
    )
    return () => run.cancel()
  }

  speak(text: string, pipeline: string | null): Promise<string | null> {
    return new Promise((resolve) => {
      this.run(
        pipeline,
        { start_stage: 'tts', end_stage: 'tts', input: { text } },
        {
          onEvent: (type, data) => {
            if (type === 'tts-end' && data.tts_output?.url) resolve(this.absolute(data.tts_output.url))
          },
          onEnd: () => resolve(null)
        }
      )
    })
  }

  private absolute(url: string): string {
    return new URL(url, this.url).href
  }

  private run(
    pipeline: string | null,
    request: Record<string, unknown>,
    events: ConstructorParameters<typeof PipelineRun>[2]
  ): PipelineRun {
    for (const old of this.runs) if (old.closed) this.runs.delete(old)
    const run = new PipelineRun(
      this.live(),
      { ...request, ...(pipeline ? { pipeline } : {}) },
      events
    )
    this.runs.add(run)
    return run
  }

  private failRuns(problem: string): void {
    for (const run of this.runs) run.fail(problem)
    this.runs.clear()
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
        this.failRuns('The connection to Home Assistant dropped.')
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
