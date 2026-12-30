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
  /** What this display is called. */
  name: string
  /** 10 to 100. */
  brightness: number
  dimAtNight: boolean
  /** How loud spoken answers are, 0 to 100. */
  volume: number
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
  name?: string
  brightness?: number
  dimAtNight?: boolean
  volume?: number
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

export interface Timer {
  id: string
  /** What it's for, or null. */
  label: string | null
  /** Seconds it runs in all, with any time added. */
  length: number
  state: 'running' | 'paused' | 'done'
  /** When it ends or ended, in milliseconds since the epoch. Null while paused. */
  endsAt: number | null
  /** Seconds left while paused, and null otherwise. */
  left: number | null
}

export interface TimerPatch {
  paused?: boolean
  /** Seconds to add. A timer that's done starts again with these. */
  add?: number
}

export interface TimersState {
  timers: Timer[]
  /** Whether there's something to make noise about. */
  ringing: boolean
}

/** Views that can be asked for by name. */
export type ViewName = 'home' | 'lights' | 'timers' | 'weather'

export type VoiceEvent =
  | { type: 'ready' }
  | { type: 'heard'; text: string }
  /** The display did it itself. Null when there is nothing left to say. */
  | { type: 'handled'; text: string | null }
  | { type: 'reply'; text: string }
  | { type: 'speech'; url: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

/** Everything the phone can ask of the device itself. */
export type SystemControl =
  | 'backlight'
  | 'volume'
  | 'micMuted'
  | 'screenOn'
  | 'bluetooth'
  | 'wifi'
  | 'temperature'
  | 'battery'
  | 'updates'
  | 'installUpdates'
  | 'reboot'
  | 'shutDown'

/** Null when the device can't say. */
export interface SystemReadings {
  wifi: { network: string; signal: number } | null
  /** Celsius. */
  temperature: number | null
  battery: { percent: number; charging: boolean } | null
  /** Gigabytes. */
  storage: { free: number; total: number } | null
  /** How many are waiting. */
  updates: number | null
}

export interface SystemState extends SystemReadings {
  /** The ones that are only pretending on this device. */
  simulated: SystemControl[]
  micMuted: boolean
  screenOn: boolean
  bluetooth: boolean
}

export interface SystemPatch {
  micMuted?: boolean
  screenOn?: boolean
  bluetooth?: boolean
}

/** What a paired phone sees. Documented in API.md. */
export interface DeviceState {
  device: { name: string; version: string; api: 1 }
  settings: Settings
  home: HomeState
  weather: { state: WeatherState['state']; temperature?: number; code?: number }
  system: SystemState
  timers: Timer[]
}

/** Where phones can reach this display. */
export interface RemoteAddress {
  url: string
  /** Whether Tailscale forwards to it. Without that, only this computer can reach it. */
  tailscale: 'ready' | 'not-forwarding' | 'missing'
  /** What to run to start forwarding. */
  command: string
}

export interface RemoteState {
  enabled: boolean
  problem: string | null
  address: RemoteAddress | null
  /** The open invitation, if there is one. */
  pairing: { link: string; expiresAt: number } | null
  phones: { id: string; name: string; pairedAt: number; connected: boolean }[]
}

export interface DashboardApi {
  getHome(): Promise<HomeState>
  onHome(listener: (home: HomeState) => void): () => void
  setLight(id: string, change: { on: boolean; brightness?: number }): Promise<void>

  getWeather(): Promise<WeatherState>
  onWeather(listener: (weather: WeatherState) => void): () => void
  searchPlaces(query: string): Promise<Place[]>

  getSettings(): Promise<Settings>
  saveSettings(patch: SettingsPatch): Promise<Settings>
  onSettings(listener: (settings: Settings) => void): () => void
  getPipelines(): Promise<Pipeline[]>

  getSystem(): Promise<SystemState>
  onSystem(listener: (system: SystemState) => void): () => void
  changeSystem(patch: SystemPatch): Promise<void>
  /** The brightness wanted right now, with night dimming worked in. */
  setBacklight(percent: number): void

  getRemote(): Promise<RemoteState>
  onRemote(listener: (remote: RemoteState) => void): () => void
  setRemoteEnabled(enabled: boolean): Promise<void>
  checkRemoteAddress(): Promise<void>
  startPairing(): Promise<void>
  stopPairing(): Promise<void>
  removePhone(id: string): Promise<void>

  getTimers(): Promise<TimersState>
  onTimers(listener: (timers: TimersState) => void): () => void
  startTimer(seconds: number, label?: string): Promise<void>
  changeTimer(id: string, patch: TimerPatch): Promise<void>
  /** Cancels a timer, or stops it ringing. */
  stopTimer(id: string): Promise<void>

  onShow(listener: (view: ViewName) => void): () => void

  startVoice(): Promise<void>
  sendAudio(chunk: ArrayBuffer): void
  finishSpeaking(): void
  cancelVoice(): void
  /** The same as saying it out loud. */
  askText(text: string): void
  onVoice(listener: (event: VoiceEvent) => void): () => void
}
