import { app, safeStorage } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Place, Settings, SettingsPatch, Units } from '../shared/types'

interface Stored {
  place: Place | null
  units: Units
  homeUrl: string
  /** The Home Assistant token, encrypted by the operating system, in base64. */
  token: string | null
  pipeline: string | null
  lights: string[] | null
}

const file = () => join(app.getPath('userData'), 'settings.json')

function defaults(): Stored {
  const fahrenheit = /-(US|BS|BZ|KY|PW)$/.test(app.getLocale()) || app.getLocaleCountryCode() === 'US'
  return {
    place: null,
    units: fahrenheit ? 'fahrenheit' : 'celsius',
    homeUrl: '',
    token: null,
    pipeline: null,
    lights: null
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
  const { token, ...rest } = load()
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

  // Write beside the file, then swap, so a crash can't leave half a file.
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(`${file()}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 })
  renameSync(`${file()}.tmp`, file())
  stored = next
  return getSettings()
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
