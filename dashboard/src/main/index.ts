import { app, BrowserWindow, ipcMain, session, systemPreferences, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { DeviceState, Settings, SettingsPatch, SystemPatch } from '../shared/types'
import { DemoHome } from './demo'
import { HomeAssistant, type HomeEvents, type HomeSource } from './homeAssistant'
import { RemoteServer } from './remote'
import {
  getRemoteSettings,
  getSettings,
  getSwitches,
  getToken,
  saveRemoteSettings,
  saveSettings,
  saveSwitches
} from './settings'
import { System } from './system'
import { findAddress } from './tailscale'
import { searchPlaces, WeatherService } from './weather'

const kiosk = process.argv.includes('--kiosk')
const devUrl = process.env.ELECTRON_RENDERER_URL
const pageUrl = devUrl ?? pathToFileURL(join(__dirname, '../renderer/index.html')).href

let window: BrowserWindow | null = null
let home: HomeSource
let system: System

const send = (channel: string, value: unknown) => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, value)
}

const events: HomeEvents = {
  onHome: (state) => {
    send('home', state)
    remote.publish()
  },
  onVoice: (event) => send('voice', event)
}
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
  goHome: () => send('go-home', null),
  restart,
  changeSystem: (patch) => system.change(patch),
  runSystem: (action) => void system.run(action),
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
    system: system.state
  }
}

/** Saves settings from this screen or a phone, and puts them to work. */
function applySettings(patch: SettingsPatch): Settings {
  const before = getSettings()
  const after = saveSettings(patch)
  if (patch.token !== undefined || after.homeUrl !== before.homeUrl) connectHome(after)
  if (patch.place !== undefined || after.units !== before.units) weather.configure(after.place, after.units)
  if (after.volume !== before.volume) void system.setVolume(after.volume)
  send('settings', after)
  remote.publish()
  return after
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
    await home.startVoice(getSettings().pipeline)
  })
  on('voice:audio', (chunk: ArrayBuffer) => home.sendAudio(chunk))
  on('voice:finish', () => home.finishSpeaking())
  on('voice:cancel', () => home.cancelVoice())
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
    home.cancelVoice()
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
        if (state.micMuted) home.cancelVoice()
        send('system', state)
        remote.publish()
      }
    })
    lockDown()
    registerHandlers()
    connectHome(settings)
    weather.configure(settings.place, settings.units)
    void system.start()
    void system.setVolume(settings.volume)
    openWindow()
    if (getRemoteSettings().enabled) void remote.start()
    app.on('activate', () => {
      if (!window) openWindow()
    })
  })
}
