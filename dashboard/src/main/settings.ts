import { app, safeStorage } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings, SettingsPatch, Timer } from '../shared/types'
import type { StoredPhone } from './remote'

interface Stored extends Omit<Settings, 'hasToken'> {
  /** The Home Assistant token, encrypted by the operating system, in base64. */
  token: string | null
  /** Phones allowed to control this display, and whether they may right now. */
  remote: { enabled: boolean; phones: StoredPhone[] }
  switches: { micMuted: boolean; bluetooth: boolean }
  timers: Timer[]
}

const file = () => join(app.getPath('userData'), 'settings.json')

function defaults(): Stored {
  const fahrenheit = /-(US|BS|BZ|KY|PW)$/.test(app.getLocale()) || app.getLocaleCountryCode() === 'US'
  return {
    name: 'Vector Sigma',
    brightness: 100,
    dimAtNight: false,
    volume: 80,
    place: null,
    units: fahrenheit ? 'fahrenheit' : 'celsius',
    homeUrl: '',
    token: null,
    pipeline: null,
    lights: null,
    remote: { enabled: false, phones: [] },
    switches: { micMuted: false, bluetooth: false },
    timers: []
  }
}

let stored: Stored | null = null

function load(): Stored {
  if (stored) return stored
  try {
    stored = { ...defaults(), ...JSON.parse(readFileSync(file(), 'utf8')) }
  } catch {
    stored = defaults()
  }
  return stored!
}

export function getSettings(): Settings {
  const { token, remote: _remote, switches: _switches, timers: _timers, ...rest } = load()
  return { ...rest, hasToken: token !== null }
}

export function getToken(): string | null {
  const { token } = load()
  if (!token) return null
  try {
    return safeStorage.decryptString(Buffer.from(token, 'base64'))
  } catch {
    return null
  }
}

export function saveSettings({ token, homeUrl, ...patch }: SettingsPatch): Settings {
  const next: Stored = { ...load(), ...patch }
  if (homeUrl !== undefined) next.homeUrl = normalizeUrl(homeUrl)
  if (token === '') next.token = null
  else if (token !== undefined) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("This computer can't store the token securely, so it wasn't saved.")
    }
    next.token = safeStorage.encryptString(token.trim()).toString('base64')
  }

  write(next)
  return getSettings()
}

export const getRemoteSettings = () => load().remote

export const saveRemoteSettings = (patch: Partial<Stored['remote']>) =>
  write({ ...load(), remote: { ...load().remote, ...patch } })

export const getSwitches = () => load().switches

export const saveSwitches = (switches: Stored['switches']) => write({ ...load(), switches })

export const getTimers = () => load().timers

export const saveTimers = (timers: Timer[]) => write({ ...load(), timers })

function write(next: Stored): void {
  // Write beside the file, then swap, so a crash can't leave half a file.
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(`${file()}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 })
  renameSync(`${file()}.tmp`, file())
  stored = next
}

/** Accepts what people type, such as "homeassistant.local:8123". */
export function normalizeUrl(input: string): string {
  const text = input.trim()
  if (!text) return ''
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`)
  } catch {
    throw new Error("That address doesn't look right. Try something like http://homeassistant.local:8123")
  }
  return url.origin
}
