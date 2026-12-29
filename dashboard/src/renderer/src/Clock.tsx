import type { WeatherState } from '@shared/types'
import { useLayoutEffect, useRef } from 'react'
import { WeatherIcon } from './icons'
import { clockParts, conditions, degrees, shortTime, todayIndex } from './sky'

interface Props {
  now: number
  weather: WeatherState
  night: boolean
  /** Whether the clock is in its strip, beside a view. */
  folded: boolean
  onHome: () => void
  onWeather: () => void
}

/** The time and weather. They fill the home screen, and fold into a strip beside every other view. */
export function Clock({ now, weather, night, folded, onHome, onWeather }: Props) {
  const { hour, minute } = clockParts(now)
  const date = new Date(now)
  const face = useRef<HTMLButtonElement>(null)

  // The minutes start beside the hour and end below it, so they need to know its width.
  useLayoutEffect(() => {
    const measure = () => {
      const [hours, colon] = face.current!.children as unknown as HTMLElement[]
      const size = parseFloat(getComputedStyle(face.current!).fontSize)
      face.current!.style.setProperty('--hour-width', String(hours.offsetWidth / size))
      face.current!.style.setProperty('--colon-width', String(colon.offsetWidth / size))
    }
    measure()
    void document.fonts.ready.then(measure)
  }, [hour])

  return (
    <header className="clock">
      <p className="date long" aria-hidden={folded}>
        {date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}
      </p>
      <button
        ref={face}
        type="button"
        className="face"
        disabled={!folded}
        aria-label={folded ? `${hour}:${minute}. Back to the home screen` : `${hour}:${minute}`}
        onClick={onHome}
      >
        <span>{hour}</span>
        <span>:</span>
        <span>{minute}</span>
      </button>
      <p className="date short" aria-hidden={!folded}>
        {date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
      </p>
      <Conditions now={now} weather={weather} night={night} folded={folded} onOpen={onWeather} />
    </header>
  )
}

function Conditions({ now, weather, night, folded, onOpen }: Pick<Props, 'now' | 'weather' | 'night' | 'folded'> & { onOpen: () => void }) {
  if (weather.state === 'loading') return null
  if (weather.state !== 'ready') {
    return (
      <button type="button" className="soft set-place" inert={folded} onClick={onOpen}>
        {weather.state === 'no-place' ? 'Choose where you live to see the weather' : weather.message}
      </button>
    )
  }
  const { temperature, feelsLike, code, days, fetchedAt } = weather.weather
  const today = days[todayIndex(now, weather.weather)]
  const range = `High ${degrees(today.high)}, low ${degrees(today.low)}`
  const age = weather.stale ? `As of ${shortTime(fetchedAt)}` : ''
  return (
    <button type="button" className="conditions" aria-label={`${degrees(temperature)}, ${conditions(code)}. Open the forecast`} onClick={onOpen}>
      <span className="reading">
        <WeatherIcon code={code} night={night} />
        <strong>{degrees(temperature)}</strong>
        <span className="detail">
          <b>{conditions(code)}</b>
          <span>
            {Math.abs(temperature - feelsLike) >= 5 ? `Feels like ${degrees(feelsLike)}. ` : ''}
            {age || range}
          </span>
        </span>
      </span>
      <span className="brief">
        <b>{conditions(code)}</b>
        <span>{age || `${degrees(today.high)} / ${degrees(today.low)}`}</span>
      </span>
    </button>
  )
}
