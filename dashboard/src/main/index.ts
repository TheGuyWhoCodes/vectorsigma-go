import { app, BrowserWindow, ipcMain, session, systemPreferences, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Settings, SettingsPatch } from '../shared/types'
import { DemoHome } from './demo'
import { HomeAssistant, type HomeEvents, type HomeSource } from './homeAssistant'
import { getSettings, getToken, saveSettings } from './settings'
import { searchPlaces, WeatherService } from './weather'

const kiosk = process.argv.includes('--kiosk')
const devUrl = process.env.ELECTRON_RENDERER_URL
const pageUrl = devUrl ?? pathToFileURL(join(__dirname, '../renderer/index.html')).href

let window: BrowserWindow | null = null
let home: HomeSource

const send = (channel: string, value: unknown) => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, value)
}

const events: HomeEvents = {
  onHome: (state) => send('home', state),
  onVoice: (event) => send('voice', event)
}
const weather = new WeatherService((state) => send('weather', state))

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
  handle('settings:save', (patch: SettingsPatch) => {
    const before = getSettings()
    const after = saveSettings(patch)
    if (patch.token !== undefined || after.homeUrl !== before.homeUrl) connectHome(after)
    if (patch.place !== undefined || after.units !== before.units) weather.configure(after.place, after.units)
    return after
  })

  handle('voice:start', async () => {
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
    lockDown()
    registerHandlers()
    connectHome(settings)
    weather.configure(settings.place, settings.units)
    openWindow()
    app.on('activate', () => {
      if (!window) openWindow()
    })
  })
}
