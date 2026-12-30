import type { Settings, SettingsPatch, SystemControl } from '@shared/types'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Backdrop } from './Backdrop'
import { Clock } from './Clock'
import { useDeck } from './deck'
import { useLive, useNow } from './hooks'
import { GearIcon } from './icons'
import { MicButton } from './MicButton'
import { useRing } from './ring'
import { SettingsSheet } from './SettingsSheet'
import { currentSpan, phaseAt, skyFor } from './sky'
import { HomeTimers, NextTimer, TimerDone } from './Timers'
import { useVoice } from './useVoice'
import { LIGHTS_PER_VIEW, LightsView } from './views/LightsView'
import { TimersView } from './views/TimersView'
import { VoiceView } from './views/VoiceView'
import { WeatherView } from './views/WeatherView'

/** A view nobody has touched for this long gives way to the home screen. */
const RETURN_HOME_MS = 120_000

/** One stop in the row of views to the right of the home screen. */
interface View {
  id: string
  title: string
  content: ReactNode
}

export function App() {
  const now = useNow()
  const home = useLive(window.dashboard.getHome, window.dashboard.onHome)
  const weather = useLive(window.dashboard.getWeather, window.dashboard.onWeather)
  const system = useLive(window.dashboard.getSystem, window.dashboard.onSystem)
  const timers = useLive(window.dashboard.getTimers, window.dashboard.onTimers)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Once the system has a real volume, everything plays at full and it does the rest.
  const ownVolume = system?.simulated.includes('volume') === false ? null : (settings?.volume ?? 100)
  const { voice, level, start, finish, dismiss, type, ask } = useVoice(ownVolume ?? 100)
  const talking = voice.phase !== 'idle'
  const ringing = timers?.ringing ?? false
  // Hold the noise while someone is talking to the display, most likely to say "stop".
  useRing(ringing && !talking, ownVolume)

  useEffect(() => {
    void window.dashboard.getSettings().then(setSettings)
    // A phone can change them too.
    return window.dashboard.onSettings(setSettings)
  }, [])

  const forecast = weather?.state === 'ready' ? weather.weather : null
  const span = currentSpan(now, forecast)
  const phase = phaseAt(now, span)
  const sky = forecast ? skyFor(forecast.code) : 'clear'
  useEffect(() => {
    document.documentElement.dataset.phase = phase
    document.documentElement.dataset.sky = sky
  }, [phase, sky])

  // To add a view, add it here. Swiping, dots and the return home come with it.
  const views: View[] = []
  if (home && settings) {
    const chosen = settings.lights
    const lights = chosen ? home.lights.filter((light) => chosen.includes(light.id)) : home.lights
    const groups = Math.max(1, Math.ceil(lights.length / LIGHTS_PER_VIEW))
    for (let i = 0; i < groups; i++) {
      const title = groups > 1 ? `Lights, ${i + 1} of ${groups}` : 'Lights'
      views.push({
        id: `lights-${i}`,
        title,
        content: (
          <LightsView
            title={title}
            home={home}
            lights={lights.slice(i * LIGHTS_PER_VIEW, (i + 1) * LIGHTS_PER_VIEW)}
            onSettings={() => setSettingsOpen(true)}
          />
        )
      })
    }
    if (forecast) {
      views.push({
        id: 'weather',
        title: 'Weather',
        content: <WeatherView now={now} weather={forecast} place={settings.place} />
      })
    }
  }

  if (timers) {
    views.push({ id: 'timers', title: 'Timers', content: <TimersView timers={timers.timers} /> })
  }

  const stage = useRef<HTMLElement>(null)
  const { page, go, handlers } = useDeck(stage, views.length, talking)

  const show = (view: string) => go(view === 'home' ? 0 : Math.max(0, views.findIndex(({ id }) => id.startsWith(view)) + 1))
  const latestShow = useRef(show)
  latestShow.current = show
  useEffect(
    () =>
      window.dashboard.onShow((view) => {
        setSettingsOpen(false)
        latestShow.current(view)
      }),
    []
  )

  // A timer that goes off comes before whatever was on screen.
  useEffect(() => {
    if (!ringing) return
    setSettingsOpen(false)
    if (voice.phase !== 'listening' && voice.phase !== 'thinking') dismiss()
  }, [ringing])

  useEffect(() => {
    if (page === 0 || settingsOpen || talking) return
    let timer = 0
    const wait = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => go(0), RETURN_HOME_MS)
    }
    const signs = ['pointerdown', 'wheel', 'keydown'] as const
    signs.forEach((sign) => window.addEventListener(sign, wait))
    wait()
    return () => {
      clearTimeout(timer)
      signs.forEach((sign) => window.removeEventListener(sign, wait))
    }
  }, [page, settingsOpen, talking])

  useEffect(() => {
    if (settingsOpen) return
    const onKey = (event: KeyboardEvent) => {
      const answered = voice.phase === 'answering' || voice.phase === 'error'
      if (event.key === '/' && (!talking || answered)) {
        event.preventDefault()
        return type()
      }
      if (talking) return void (event.key === 'Escape' && dismiss())
      if (event.key === 'ArrowRight') go(page + 1)
      else if (event.key === 'ArrowLeft') go(page - 1)
      else if (event.key === 'Escape') go(0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [page, settingsOpen, voice.phase])

  const save = async (patch: SettingsPatch) => {
    // Show the choice at once, so a control never snaps back while it's being saved.
    const { token: _token, homeUrl: _homeUrl, ...choices } = patch
    setSettings((before) => before && { ...before, ...choices })
    try {
      setSettings(await window.dashboard.saveSettings(patch))
    } catch (error) {
      setSettings(await window.dashboard.getSettings())
      throw error
    }
  }

  // Night takes it down to two fifths of what was chosen.
  const brightness = settings ? Math.max(10, settings.brightness * (settings.dimAtNight && !span.daytime ? 0.4 : 1)) : 100
  // Until there's a real backlight, darken the picture instead. The same goes for turning the screen off.
  const pretend = (control: SystemControl) => system?.simulated.includes(control) ?? true
  const dark = system?.screenOn === false
  const shade = dark && pretend('screenOn') ? 1 : pretend('backlight') ? ((100 - brightness) / 90) * 0.85 : 0
  useEffect(() => window.dashboard.setBacklight(Math.round(brightness)), [brightness])
  useEffect(() => document.documentElement.style.setProperty('--shade', shade.toFixed(3)), [shade])

  useEffect(() => {
    if (dark) setSettingsOpen(false)
  }, [dark])
  const micMuted = system?.micMuted ?? false
  useEffect(() => {
    if (micMuted) dismiss()
  }, [micMuted])

  const ready = home && weather && settings
  const folded = page > 0 || talking

  return (
    <>
      <main className="stage" ref={stage} {...handlers}>
        {ready && (
          <>
            <Backdrop now={now} span={span} weather={forecast} />
            <button type="button" className="soft gear" aria-label="Settings" inert={folded} onClick={() => setSettingsOpen(true)}>
              <GearIcon />
            </button>
            <Clock
              now={now}
              weather={weather}
              night={!span.daytime}
              folded={folded}
              onHome={() => (talking ? dismiss() : go(0))}
              onWeather={() => {
                if (talking) return
                if (forecast) show('weather')
                else setSettingsOpen(true)
              }}
            />

            {timers && <HomeTimers timers={timers.timers} inert={folded} onOpen={() => show('timers')} />}
            {timers && <NextTimer timers={timers.timers} inert={!folded || talking} onOpen={() => show('timers')} />}

            <div className="views">
              <div className="track">
                {views.map(({ id, title, content }, i) => (
                  <section key={id} className="view" aria-label={title} inert={page !== i + 1 || talking}>
                    {content}
                  </section>
                ))}
              </div>
              <VoiceView voice={voice} level={level} onAsk={ask} onDismiss={dismiss} />
            </div>

            {timers && !talking && <TimerDone timers={timers.timers} />}
            <MicButton voice={voice} muted={micMuted} level={level} onStart={() => void start()} onFinish={finish} />
            <nav className="dots" aria-label="Views" inert={talking}>
              {['Home', ...views.map(({ title }) => title)].map((title, i) => (
                <button
                  key={title}
                  type="button"
                  aria-label={title}
                  aria-current={page === i ? 'page' : undefined}
                  onClick={() => go(i)}
                />
              ))}
            </nav>
          </>
        )}
      </main>
      {/* When the screen is off, the first touch only wakes it. */}
      <div
        className={dark ? 'shade off' : 'shade'}
        onPointerDown={dark ? () => void window.dashboard.changeSystem({ screenOn: true }) : undefined}
      />
      {settingsOpen && home && settings && (
        <SettingsSheet settings={settings} home={home} micMuted={micMuted} onSave={save} onClose={() => setSettingsOpen(false)} />
      )}
    </>
  )
}
