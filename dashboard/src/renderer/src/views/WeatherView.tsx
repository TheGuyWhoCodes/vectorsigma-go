import type { Settings, Weather } from '@shared/types'
import { WeatherIcon } from '../icons'
import { conditions, degrees, falling, shortTime, todayIndex } from '../sky'

export function WeatherView({ now, weather, place }: { now: number; weather: Weather; place: Settings['place'] }) {
  const first = todayIndex(now, weather)
  const days = weather.days.slice(first, first + 6)
  const low = Math.min(...days.map((day) => day.low))
  const spread = Math.max(1, Math.max(...days.map((day) => day.high)) - low)
  return (
    <>
      <header>
        <h1>{place?.name.split(',')[0] ?? 'Weather'}</h1>
        <p>
          Sunrise {shortTime(days[0].sunrise)}, sunset {shortTime(days[0].sunset)}
        </p>
      </header>
      <ol className="days">
        {days.map((day, i) => (
          <li key={day.time}>
            {/* Noon, so the weekday is right even from another time zone. */}
            <h2>{i === 0 ? 'Today' : new Date(day.time + 12 * 3_600_000).toLocaleDateString([], { weekday: 'long' })}</h2>
            <WeatherIcon code={day.code} />
            <p>
              {conditions(day.code)}
              {day.rainChance >= 10 && (
                <em>
                  {Math.round(day.rainChance)}% chance of {falling(day.code)}
                </em>
              )}
            </p>
            <span className="low">{degrees(day.low)}</span>
            <span className="range" aria-hidden="true">
              <span
                style={{
                  left: `${((day.low - low) / spread) * 100}%`,
                  right: `${100 - ((day.high - low) / spread) * 100}%`
                }}
              />
            </span>
            <span className="high">{degrees(day.high)}</span>
          </li>
        ))}
      </ol>
    </>
  )
}
