import type { Weather } from '@shared/types'
import { degrees, falling, heightAt, hourName, moonAge, ridge, type Span } from './sky'

/** The sky behind everything, and the next day's temperatures as the land under it. */
export function Backdrop({ now, span, weather }: { now: number; span: Span; weather: Weather | null }) {
  const { along, up } = heightAt(now, span)
  const land = weather && ridge(now, weather)
  return (
    <div className="backdrop">
      <div className="orb" style={{ left: `${64 + along * 28}%`, top: `${44 - up * 28}%` }}>
        {!span.daytime && <Moon age={moonAge(now)} />}
      </div>
      {land && (
        <section className="ridge" aria-label="Next 24 hours">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={land.path} />
          </svg>
          <ol>
            {land.marks.map((mark) => (
              <li key={mark.time} style={{ left: `${mark.x}%` }}>
                <strong style={{ bottom: `${mark.height}%` }}>{degrees(mark.temperature)}</strong>
                {mark.rainChance >= 20 && (
                  <em>
                    {Math.round(mark.rainChance)}% {falling(mark.code)}
                  </em>
                )}
                <span>{hourName(mark.time)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}

/** Tonight's moon, in its real phase. */
function Moon({ age }: { age: number }) {
  const shade = Math.cos(2 * Math.PI * age)
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true">
      <circle r="48" className="dark-side" />
      <path
        transform={age > 0.5 ? 'scale(-1 1)' : undefined}
        d={`M0 -48A48 48 0 0 1 0 48A${Math.abs(shade) * 48} 48 0 0 ${shade > 0 ? 0 : 1} 0 -48Z`}
      />
    </svg>
  )
}
