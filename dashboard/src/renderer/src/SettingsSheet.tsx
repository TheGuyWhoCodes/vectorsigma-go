import type { HomeState, Pipeline, Place, Settings, SettingsPatch, Units } from '@shared/types'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check } from './Check'
import { plainError } from './hooks'
import { PhoneSettings } from './PhoneSettings'

interface Props {
  settings: Settings
  home: HomeState
  micMuted: boolean
  onSave: (patch: SettingsPatch) => Promise<void>
  onClose: () => void
}

export function SettingsSheet({ settings, home, micMuted, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog ref={dialog} className="settings" aria-label="Settings" onClose={onClose}>
      <header>
        <h1>Settings</h1>
        <button type="button" onClick={() => dialog.current?.close()}>
          Done
        </button>
      </header>
      <DisplaySettings settings={settings} micMuted={micMuted} onSave={onSave} />
      <WeatherSettings settings={settings} onSave={onSave} />
      <HomeSettings settings={settings} home={home} onSave={onSave} />
      {home.status.state === 'connected' && <VoiceSettings settings={settings} onSave={onSave} />}
      {home.status.state === 'connected' && home.lights.length > 0 && (
        <LightSettings settings={settings} home={home} onSave={onSave} />
      )}
      <PhoneSettings />
    </dialog>
  )
}

type Part = Pick<Props, 'settings' | 'onSave'>

function DisplaySettings({ settings, micMuted, onSave }: Part & Pick<Props, 'micMuted'>) {
  const [name, setName] = useState(settings.name)
  useEffect(() => setName(settings.name), [settings.name])
  const rename = () => {
    const next = name.trim()
    if (next && next !== settings.name) void onSave({ name: next })
    else setName(settings.name)
  }
  return (
    <section>
      <h2>This display</h2>
      <label>
        Name
        <input
          value={name}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => event.key === 'Enter' && rename()}
        />
      </label>
      <Slider label="Brightness" min={10} value={settings.brightness} onChange={(brightness) => void onSave({ brightness })} />
      <Slider label="Voice volume" min={0} value={settings.volume} onChange={(volume) => void onSave({ volume })} />
      <Check checked={settings.dimAtNight} onChange={(dimAtNight) => onSave({ dimAtNight })}>
        Dim after sunset
      </Check>
      <Check checked={micMuted} onChange={(muted) => window.dashboard.changeSystem({ micMuted: muted })}>
        Mute the microphone
      </Check>
    </section>
  )
}

/** Follows the finger right away, and saves a few times a second. */
function Slider({ label, min, value, onChange }: { label: string; min: number; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const sent = useRef(0)
  useEffect(() => {
    if (draft === null) return
    const timer = setTimeout(
      () => {
        sent.current = Date.now()
        if (draft !== value) onChange(draft)
        else setDraft(null)
      },
      Math.max(0, 150 - (Date.now() - sent.current))
    )
    return () => clearTimeout(timer)
  }, [draft, value])
  const shown = draft ?? value
  return (
    <label className="row slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={100}
        value={shown}
        style={{ '--at': (shown - min) / (100 - min) }}
        onChange={(event) => setDraft(event.target.valueAsNumber)}
      />
      <output>{shown}%</output>
    </label>
  )
}

function WeatherSettings({ settings, onSave }: Part) {
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [problem, setProblem] = useState('')

  const search = async (event: FormEvent) => {
    event.preventDefault()
    setProblem('')
    try {
      setPlaces(await window.dashboard.searchPlaces(query))
    } catch (error) {
      setProblem(plainError(error))
    }
  }

  return (
    <section>
      <h2>Weather</h2>
      <p>{settings.place ? `Showing ${settings.place.name}.` : 'Pick a town or postal code.'}</p>
      <form className="row" onSubmit={search}>
        <input
          aria-label="Town or postal code"
          placeholder="Town or postal code"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" disabled={query.trim().length < 2}>
          Search
        </button>
      </form>
      {problem && <p role="alert">{problem}</p>}
      {places?.length === 0 && <p>No match. Try just the town's name.</p>}
      {!!places?.length && (
        <ul className="choices">
          {places.map((place) => (
            <li key={`${place.latitude},${place.longitude}`}>
              <button
                type="button"
                onClick={() => {
                  void onSave({ place })
                  setPlaces(null)
                  setQuery('')
                }}
              >
                {place.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="row">
        Temperature in
        <select value={settings.units} onChange={(event) => void onSave({ units: event.target.value as Units })}>
          <option value="fahrenheit">Fahrenheit</option>
          <option value="celsius">Celsius</option>
        </select>
      </label>
    </section>
  )
}

function HomeSettings({ settings, home, onSave }: Part & Pick<Props, 'home'>) {
  const [url, setUrl] = useState(settings.homeUrl)
  const [token, setToken] = useState('')
  useEffect(() => setUrl(settings.homeUrl), [settings.homeUrl])
  const [problem, setProblem] = useState('')

  const connect = async (event: FormEvent) => {
    event.preventDefault()
    setProblem('')
    try {
      await onSave({ homeUrl: url, ...(token ? { token } : {}) })
      setToken('')
    } catch (error) {
      setProblem(plainError(error))
    }
  }

  const status = {
    demo: 'Not connected. The lights on screen are pretend ones.',
    connecting: 'Connecting.',
    connected: `Connected, with ${home.lights.length} ${home.lights.length === 1 ? 'light' : 'lights'}.`,
    error: home.status.state === 'error' ? home.status.message : ''
  }[home.status.state]

  return (
    <section>
      <h2>Home Assistant</h2>
      <p role="status">{problem || status}</p>
      <form onSubmit={connect}>
        <label>
          Address
          <input value={url} placeholder="http://homeassistant.local:8123" onChange={(event) => setUrl(event.target.value)} />
        </label>
        <label>
          Access token
          <input
            type="password"
            autoComplete="off"
            value={token}
            placeholder={settings.hasToken ? 'Saved. Paste a new one to replace it' : 'Paste it here'}
            onChange={(event) => setToken(event.target.value)}
          />
        </label>
        <p className="hint">
          In Home Assistant, open your profile, then Security, and create a long-lived access token.
        </p>
        <div className="row">
          <button type="submit" disabled={!url.trim() || !(token || settings.hasToken)}>
            Connect
          </button>
          {settings.hasToken && (
            <button type="button" className="soft quiet" onClick={() => void onSave({ token: '' })}>
              Forget token
            </button>
          )}
        </div>
      </form>
    </section>
  )
}

function VoiceSettings({ settings, onSave }: Part) {
  const [pipelines, setPipelines] = useState<Pipeline[]>([])
  const [problem, setProblem] = useState('')
  useEffect(() => {
    window.dashboard.getPipelines().then(setPipelines, (error) => setProblem(plainError(error)))
  }, [])

  return (
    <section>
      <h2>Voice</h2>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        <label className="row">
          Answered by
          <select value={settings.pipeline ?? ''} onChange={(event) => void onSave({ pipeline: event.target.value || null })}>
            <option value="">Your preferred assistant</option>
            {pipelines.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  )
}

function LightSettings({ settings, home, onSave }: Part & Pick<Props, 'home'>) {
  const all = home.lights.map((light) => light.id)
  const shown = settings.lights ?? all
  const toggle = (id: string) => {
    const next = shown.includes(id) ? shown.filter((other) => other !== id) : [...shown, id]
    void onSave({ lights: all.every((light) => next.includes(light)) ? null : next })
  }
  return (
    <section>
      <h2>Lights to show</h2>
      <ul className="checks">
        {home.lights.map((light) => (
          <li key={light.id}>
            <label>
              <input type="checkbox" checked={shown.includes(light.id)} onChange={() => toggle(light.id)} />
              {light.name}
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}
