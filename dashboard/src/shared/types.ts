/** Everything that crosses between the main process and the screen. */

export interface Light {
  id: string
  name: string
  on: boolean
  /** 0 to 100. */
  brightness: number
  dimmable: boolean
  available: boolean
  /** The bulb's current color, when it reports one. */
  color?: string
}

export type HomeStatus =
  | { state: 'demo' }
  | { state: 'connecting' }
  | { state: 'connected' }
  | { state: 'error'; message: string }

export interface HomeState {
  status: HomeStatus
  lights: Light[]
}

export interface Place {
  name: string
  latitude: number
  longitude: number
}

export interface Hour {
  /** Milliseconds since the epoch. */
  time: number
  temperature: number
  rainChance: number
  code: number
}

export interface Day {
  time: number
  high: number
  low: number
  rainChance: number
  code: number
  sunrise: number
  sunset: number
}

export interface Weather {
  temperature: number
  feelsLike: number
  code: number
  hours: Hour[]
  days: Day[]
  fetchedAt: number
}

export type WeatherState =
  | { state: 'no-place' }
  | { state: 'loading' }
  | { state: 'ready'; weather: Weather; stale: boolean }
  | { state: 'error'; message: string }

export type Units = 'fahrenheit' | 'celsius'

/** What the screen may know. The access token never leaves the main process. */
export interface Settings {
  place: Place | null
  units: Units
  homeUrl: string
  hasToken: boolean
  /** Assist pipeline id, or null for Home Assistant's preferred one. */
  pipeline: string | null
  /** Light ids to show, or null for all of them. */
  lights: string[] | null
}

export interface SettingsPatch {
  place?: Place | null
  units?: Units
  homeUrl?: string
  /** An empty string forgets the saved token. */
  token?: string
  pipeline?: string | null
  lights?: string[] | null
}

export interface Pipeline {
  id: string
  name: string
}

export type VoiceEvent =
  | { type: 'ready' }
  | { type: 'heard'; text: string }
  | { type: 'reply'; text: string }
  | { type: 'speech'; url: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

export interface DashboardApi {
  getHome(): Promise<HomeState>
  onHome(listener: (home: HomeState) => void): () => void
  setLight(id: string, change: { on: boolean; brightness?: number }): Promise<void>

  getWeather(): Promise<WeatherState>
  onWeather(listener: (weather: WeatherState) => void): () => void
  searchPlaces(query: string): Promise<Place[]>

  getSettings(): Promise<Settings>
  saveSettings(patch: SettingsPatch): Promise<Settings>
  getPipelines(): Promise<Pipeline[]>

  startVoice(): Promise<void>
  sendAudio(chunk: ArrayBuffer): void
  finishSpeaking(): void
  cancelVoice(): void
  onVoice(listener: (event: VoiceEvent) => void): () => void
}
