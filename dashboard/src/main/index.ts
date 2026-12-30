import { app, BrowserWindow, ipcMain, powerSaveBlocker, session, systemPreferences, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DeviceState, Settings, SettingsPatch, SystemPatch, TimerPatch, TimersState } from '../shared/types'
import { Conversation } from './conversation'
import { DemoHome } from './demo'
import { Display } from './display'
import { HomeAssistant, type HomeEvents, type HomeSource } from './homeAssistant'
import { RemoteServer } from './remote'
import {
  getRemoteSettings,
  getSettings,
  getSwitches,
  getTimers,
  getToken,
  saveRemoteSettings,
  saveSettings,
  saveSwitches,
  saveTimers
} from './settings'
import { System } from './system'
import { findAddress } from './tailscale'
import { Timers } from './timers'
import { searchPlaces, WeatherService } from './weather'

const kiosk = process.argv.includes('--kiosk')
const devUrl = process.env.ELECTRON_RENDERER_URL
const pageUrl = devUrl ?? pathToFileURL(join(__dirname, '../renderer/index.html')).href

let window: BrowserWindow | null = null
let home: HomeSource
let system: System
let timers: Timers
let display: Display

const send = (channel: string, value: unknown) => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, value)
}

const events: HomeEvents = {
  onHome: (state) => {
    send('home', state)
    remote.publish()
  }
}
const conversation = new Conversation({
  home: () => home,
  pipeline: () => getSettings().pipeline,
  command: (text) => display.handle(text),
  emit: (event) => send('voice', event)
})
const weather = new WeatherService((state) => {
  send('weather', state)
  remote.publish()
})

const remote = new RemoteServer({
  getState: deviceState,
  saveSettings: applySettings,
  searchPlaces,
  getPipelines: () => home.getPipelines(),
  getPicture: takePicture,
  goHome: () => send('show', 'home'),
  restart,
  changeSystem: (patch) => system.change(patch),
  runSystem: (action) => void system.run(action),
  startTimer: (seconds, label) => void timers.start(seconds, label),
  changeTimer: (id, patch) => timers.change(id, patch),
  stopTimer: (id) => timers.stop(id),
  getRemoteSettings,
  saveRemoteSettings,
  findAddress,
  onRemote: (state) => send('remote', state)
})

function deviceState(): DeviceState {
  const settings = getSettings()
  const { state } = weather
  return {
    device: { name: settings.name, version: app.getVersion(), api: 1 },
    settings,
    home: home.state,
    weather: {
      state: state.state,
      ...(state.state === 'ready' ? { temperature: state.weather.temperature, code: state.weather.code } : {})
    },
    system: system.state,
    timers: timers.state.timers
  }
}

/** Saves settings from this screen or a phone, and puts them to work. */
function applySettings(patch: SettingsPatch): Settings {
  const before = getSettings()
  const after = saveSettings(patch)
  if (patch.token !== undefined || after.homeUrl !== before.homeUrl) connectHome(after)
  if (patch.place !== undefined || after.units !== before.units) weather.configure(after.place, after.units)
  if (after.volume !== before.volume) setLoudness()
  send('settings', after)
  remote.publish()
  return after
}

/** A timer that can't be heard is no use, so it never rings quieter than this. */
const QUIETEST_RING = 30

function setLoudness(): void {
  const { volume } = getSettings()
  void system.setVolume(timers.state.ringing ? Math.max(QUIETEST_RING, volume) : volume)
}

let ringing = false
let awake: number | null = null

function onTimers(state: TimersState): void {
  // Don't let this computer doze off with something in the oven.
  const running = state.timers.some((timer) => timer.state === 'running')
  if (running && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension')
  if (!running && awake !== null) {
    powerSaveBlocker.stop(awake)
    awake = null
  }
  if (state.ringing && !ringing) {
    if (!system.state.screenOn) void system.change({ screenOn: true }).catch(() => {})
    if (!window) openWindow()
  }
  if (state.ringing !== ringing) {
    ringing = state.ringing
    setLoudness()
  }
  send('timers', state)
  remote.publish()
}

async function takePicture(): Promise<Buffer | null> {
  if (!window || window.isDestroyed() || window.isMinimized() || !window.isVisible()) return null
  // A covered window may never answer.
  const late = new Promise<null>((resolve) => setTimeout(resolve, 3_000, null))
  const picture = await Promise.race([window.webContents.capturePage(), late])
  if (!picture || picture.isEmpty()) return null
  return picture.resize({ width: Math.min(1200, picture.getSize().width) }).toJPEG(80)
}

function restart(): void {
  // Vite's dev server would stop along with the app, so there, only the screen starts over.
  if (devUrl) return window?.webContents.reload()
  app.relaunch()
  app.exit()
}

function connectHome({ homeUrl }: Settings): void {
  home?.stop()
  const token = getToken()
  home = homeUrl && token ? new HomeAssistant(homeUrl, token, events) : new DemoHome(events)
  events.onHome(home.state)
}

const isOurPage = (url: string | undefined) =>
  !!url && (devUrl ? new URL(url).origin === new URL(devUrl).origin : url.split(/[?#]/)[0] === pageUrl)

/** Answers only the dashboard itself, never another page. */
function handle<T extends unknown[]>(channel: string, listener: (...args: T) => unknown): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args) => {
    if (!isOurPage(event.senderFrame?.url)) throw new Error('Blocked')
    return listener(...(args as T))
  })
}

function on<T extends unknown[]>(channel: string, listener: (...args: T) => void): void {
  ipcMain.on(channel, (event, ...args) => {
    if (isOurPage(event.senderFrame?.url)) listener(...(args as T))
  })
}

function registerHandlers(): void {
  handle('home:get', () => home.state)
  handle('home:light', (id: string, change: { on: boolean; brightness?: number }) => home.setLight(id, change))
  handle('home:pipelines', () => home.getPipelines())
  handle('weather:get', () => weather.state)
  handle('weather:places', (query: string) => searchPlaces(query))
  handle('settings:get', () => getSettings())
  handle('settings:save', applySettings)

  handle('system:get', () => system.state)
  handle('system:change', (patch: SystemPatch) => system.change(patch))
  on('system:backlight', (percent: number) => void system.setBacklight(percent))

  handle('remote:get', () => remote.state)
  handle('remote:enable', (enabled: boolean) => remote.setEnabled(enabled))
  handle('remote:address', () => remote.checkAddress())
  handle('remote:pair', () => remote.startPairing())
  handle('remote:stop-pairing', () => remote.stopPairing())
  handle('remote:remove', (id: string) => remote.removePhone(id))

  handle('voice:start', async () => {
    if (system.state.micMuted) throw new Error('The microphone is muted. Turn it back on in Settings or on your phone.')
    if (process.platform === 'darwin' && !(await systemPreferences.askForMediaAccess('microphone'))) {
      throw new Error(
        'macOS is blocking the microphone. Allow it in System Settings, under Privacy & Security, then Microphone.'
      )
    }
    conversation.start()
  })
  on('voice:audio', (chunk: ArrayBuffer) => conversation.send(chunk))
  on('voice:finish', () => conversation.finish())
  on('voice:cancel', () => conversation.cancel())
  on('voice:text', (text: string) => conversation.ask(text.trim().slice(0, 500)))

  handle('timers:get', () => timers.state)
  handle('timers:start', (seconds: number, label?: string) => void timers.start(seconds, label))
  handle('timers:change', (id: string, patch: TimerPatch) => void timers.change(id, patch))
  handle('timers:stop', (id: string) => void timers.stop(id))
}

function lockDown(): void {
  // The microphone, for the dashboard's own page. Nothing else.
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow, details) => {
    const audioOnly = 'mediaTypes' in details && details.mediaTypes?.every((type) => type === 'audio')
    allow(permission === 'media' && !!audioOnly && isOurPage(contents.getURL()))
  })
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event) => {
      if (!isOurPage(event.url)) event.preventDefault()
    })
  })
}

function openWindow(): void {
  window = new BrowserWindow({
    // The Pixelbook's shape, at two thirds of its size.
    width: 1280,
    height: 720,
    minWidth: 800,
    minHeight: 450,
    useContentSize: true,
    kiosk,
    title: 'Vector Sigma',
    backgroundColor: '#172a45',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      // Keep time and voice running while something else is in front.
      backgroundThrottling: false,
      // Spoken answers arrive long after the tap that asked for them.
      autoplayPolicy: 'no-user-gesture-required'
    }
  })
  if (!kiosk) window.setAspectRatio(16 / 9)
  window.once('ready-to-show', () => window?.show())
  window.on('closed', () => {
    window = null
    conversation.cancel()
  })
  void window.loadURL(pageUrl)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  void app.whenReady().then(() => {
    const settings = getSettings()
    system = new System({
      switches: getSwitches(),
      onSwitches: saveSwitches,
      onChange: (state) => {
        // Muting stops a conversation that's already listening.
        if (state.micMuted) conversation.cancel()
        send('system', state)
        remote.publish()
      }
    })
    timers = new Timers(getTimers(), { onSave: saveTimers, onChange: onTimers })
    display = new Display({
      getSettings,
      saveSettings: applySettings,
      changeSystem: (patch) => system.change(patch),
      show: (view) => send('show', view),
      weather: () => weather.state.state,
      timers
    })
    lockDown()
    registerHandlers()
    connectHome(settings)
    weather.configure(settings.place, settings.units)
    void system.start()
    setLoudness()
    openWindow()
    timers.begin()
    if (getRemoteSettings().enabled) void remote.start()
    app.on('activate', () => {
      if (!window) openWindow()
    })
  })
}
