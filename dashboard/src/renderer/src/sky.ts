import type { Weather } from '@shared/types'

const HOUR = 3_600_000
const MINUTE = 60_000

export type Phase = 'night' | 'dawn' | 'day' | 'dusk'

/** The stretch of day or night that's happening now. */
export interface Span {
  start: number
  end: number
  daytime: boolean
}

export function currentSpan(now: number, weather: Weather | null): Span {
  const turns = weather
    ? weather.days.flatMap((d) => [
        { time: d.sunrise, rises: true },
        { time: d.sunset, rises: false }
      ])
    : fallbackTurns(now)
  for (let i = 0; i < turns.length - 1; i++) {
    if (turns[i].time <= now && now < turns[i + 1].time) {
      return { start: turns[i].time, end: turns[i + 1].time, daytime: turns[i].rises }
    }
  }
  return weather ? currentSpan(now, null) : { start: now, end: now + 12 * HOUR, daytime: true }
}

/** Six to six, until there's a forecast to say better. */
function fallbackTurns(now: number): { time: number; rises: boolean }[] {
  return [-1, 0, 1].flatMap((offset) => {
    const at = (hour: number) => {
      const date = new Date(now)
      date.setDate(date.getDate() + offset)
      return date.setHours(hour, 0, 0, 0)
    }
    return [
      { time: at(6), rises: true },
      { time: at(18), rises: false }
    ]
  })
}

export function phaseAt(now: number, span: Span): Phase {
  const edge = 40 * MINUTE
  if (now - span.start < edge) return span.daytime ? 'dawn' : 'dusk'
  if (span.end - now < edge) return span.daytime ? 'dusk' : 'dawn'
  return span.daytime ? 'day' : 'night'
}

/** Where the sun or moon is on its way across: 0 to 1 along, and 0 to 1 up. */
export function heightAt(time: number, span: Span): { along: number; up: number } {
  const along = Math.max(0, Math.min(1, (time - span.start) / (span.end - span.start)))
  return { along, up: Math.sin(Math.PI * along) }
}

/** 0 is a new moon, 0.5 is full. Counted from the new moon of January 6, 2000. */
export function moonAge(time: number): number {
  const months = (time - Date.UTC(2000, 0, 6, 18, 14)) / (29.530588853 * 24 * HOUR)
  return months - Math.floor(months)
}

/** The next day of temperatures, drawn as a ridge. Both axes run from 0 to 100. */
export interface Ridge {
  path: string
  marks: { time: number; x: number; height: number; temperature: number; rainChance: number; code: number }[]
}

/** Now sits just past the clock's strip, so the microphone keeps its corner. */
const NOW_X = 18

export function ridge(now: number, weather: Weather): Ridge {
  const day = weather.hours.filter(({ time }) => time > now - HOUR && time <= now + 25 * HOUR)
  const low = Math.min(...day.map((hour) => hour.temperature))
  const high = Math.max(...day.map((hour) => hour.temperature))
  const place = (time: number, temperature: number) => ({
    x: NOW_X + ((100 - NOW_X) * (time - now)) / (24 * HOUR),
    // A day that barely changes should look flat.
    height: 48 + (34 * (temperature - low)) / Math.max(8, high - low)
  })
  const inside = weather.hours.filter(({ time }) => time > now - 9 * HOUR && time < now + 27 * HOUR)
  const points = inside.map(({ time, temperature }) => {
    const { x, height } = place(time, temperature)
    return { x, y: 100 - Math.max(30, Math.min(92, height)) }
  })
  return {
    path: points.length > 1 ? `${smooth(points)}L${points.at(-1)!.x.toFixed(2)} 100L${points[0].x.toFixed(2)} 100Z` : '',
    marks: inside
      .filter(({ time }) => time > now + 1.5 * HOUR && time < now + 22.5 * HOUR && new Date(time).getHours() % 3 === 0)
      .map((hour) => ({ ...hour, ...place(hour.time, hour.temperature) }))
  }
}

/** A soft line through every point. */
function smooth(points: { x: number; y: number }[]): string {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]
  const show = (...values: number[]) => values.map((value) => value.toFixed(2)).join(' ')
  return points.reduce((path, point, i) => {
    if (!i) return `M${show(point.x, point.y)}`
    const [a, b, c, d] = [at(i - 2), at(i - 1), point, at(i + 1)]
    return `${path}C${show(b.x + (c.x - a.x) / 6, b.y + (c.y - a.y) / 6, c.x - (d.x - b.x) / 6, c.y - (d.y - b.y) / 6, c.x, c.y)}`
  }, '')
}

export type Sky = 'clear' | 'cloudy' | 'wet' | 'snowy'

export function skyFor(code: number): Sky {
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowy'
  if (code >= 51) return 'wet'
  if (code >= 3) return 'cloudy'
  return 'clear'
}

/** World Meteorological Organization weather codes, in everyday words. */
export function conditions(code: number): string {
  if (code === 0) return 'Clear'
  if (code === 1) return 'Mostly clear'
  if (code === 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code === 45 || code === 48) return 'Foggy'
  if (code >= 51 && code <= 55) return 'Drizzle'
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'Icy rain'
  if (code >= 61 && code <= 65) return code === 61 ? 'Light rain' : code === 65 ? 'Heavy rain' : 'Rain'
  if (code >= 71 && code <= 77) return code === 71 ? 'Light snow' : code === 75 ? 'Heavy snow' : 'Snow'
  if (code >= 80 && code <= 82) return 'Showers'
  if (code === 85 || code === 86) return 'Snow showers'
  if (code >= 95) return 'Thunderstorms'
  return 'Unsettled'
}

/** What the chance is a chance of. */
export const falling = (code: number) => (skyFor(code) === 'snowy' ? 'snow' : 'rain')

export const degrees = (value: number) => `${Math.round(value) || 0}°`

/** Today's entry. Days start at local midnight, so the last one that has begun is today. */
export function todayIndex(now: number, weather: Weather): number {
  return Math.max(0, weather.days.findLastIndex((day) => day.time <= now))
}

/** Hours and minutes, written the way this computer writes the time. */
export function clockParts(time: number): { hour: string; minute: string } {
  const parts = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).formatToParts(time)
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? ''
  return { hour: part('hour'), minute: part('minute') }
}

export const shortTime = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()

export const hourName = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric' }).toLowerCase()
