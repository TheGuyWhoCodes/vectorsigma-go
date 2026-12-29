import { afterEach, expect, test, vi } from 'vitest'
import { parseForecast, WeatherService } from '../src/main/weather'
import { currentSpan, heightAt, moonAge, phaseAt, ridge, todayIndex } from '../src/renderer/src/sky'
import type { WeatherState } from '../src/shared/types'

const HOUR = 3600
const midnight = Math.floor(new Date(2026, 11, 28).getTime() / 1000)

export const sample = () => {
  const hours = Array.from({ length: 72 }, (_, i) => i)
  const days = [0, 1, 2]
  return {
    current: { temperature_2m: 43.6, apparent_temperature: 36.2, weather_code: 2 },
    hourly: {
      time: hours.map((h) => midnight + h * HOUR),
      temperature_2m: hours.map((h) => 35 + 10 * Math.sin(((h - 9) / 24) * 2 * Math.PI)),
      precipitation_probability: hours.map((h) => (h === 38 ? 60 : h === 40 ? null : 0)),
      weather_code: hours.map(() => 2)
    },
    daily: {
      time: days.map((d) => midnight + d * 24 * HOUR),
      weather_code: [0, 2, 61],
      temperature_2m_max: [50, 48, 41],
      temperature_2m_min: [22, 27, 25],
      precipitation_probability_max: [0, null, 70],
      sunrise: days.map((d) => midnight + (d * 24 + 7.35) * HOUR),
      sunset: days.map((d) => midnight + (d * 24 + 16.7) * HOUR)
    }
  }
}
const at = (day: number, hour: number) => (midnight + (day * 24 + hour) * HOUR) * 1000

afterEach(() => void vi.useRealTimers())

test('the sky spans today by day, and tonight by night', () => {
  const weather = parseForecast(sample())
  const noon = currentSpan(at(1, 12), weather)
  expect(noon).toEqual({ start: at(1, 7.35), end: at(1, 16.7), daytime: true })
  expect(currentSpan(at(1, 22), weather)).toEqual({ start: at(1, 16.7), end: at(2, 7.35), daytime: false })
  expect(currentSpan(at(1, 3), weather)).toEqual({ start: at(0, 16.7), end: at(1, 7.35), daytime: false })
  expect(phaseAt(at(1, 7.5), noon)).toBe('dawn')
  expect(phaseAt(at(1, 12), noon)).toBe('day')
  expect(phaseAt(at(1, 16.5), noon)).toBe('dusk')
  expect(todayIndex(at(1, 0.1), weather)).toBe(1)
})

test('the sun is highest halfway through the day', () => {
  const span = { start: 0, end: 100, daytime: true }
  expect(heightAt(50, span)).toEqual({ along: 0.5, up: 1 })
  expect(heightAt(0, span).up).toBeCloseTo(0)
  expect(heightAt(100, span).up).toBeCloseTo(0)
})

test('works without a forecast at any hour', () => {
  for (let hour = 0; hour < 24; hour++) {
    const now = at(1, hour)
    const span = currentSpan(now, null)
    expect(span.start).toBeLessThanOrEqual(now)
    expect(span.end).toBeGreaterThan(now)
  }
})

test('the ridge shows the next day of temperatures and rain', () => {
  const weather = parseForecast(sample())
  const { marks, path } = ridge(at(1, 12.2), weather)
  expect(marks.map((m) => [new Date(m.time).getHours(), m.rainChance])).toEqual([
    [15, 0], [18, 0], [21, 0], [0, 0], [3, 0], [6, 0], [9, 0]
  ])
  const byHeight = marks.toSorted((a, b) => a.height - b.height).map((m) => m.temperature)
  expect(byHeight).toEqual(byHeight.toSorted((a, b) => a - b))
  expect(path).not.toMatch(/NaN|Infinity/)
})

test('knows the moon', () => {
  // Full on January 3, 2026, and new on August 12, 2026, when it covered the sun.
  expect(moonAge(Date.UTC(2026, 0, 3, 10))).toBeCloseTo(0.5, 1)
  expect(Math.cos(2 * Math.PI * moonAge(Date.UTC(2026, 7, 12, 17)))).toBeGreaterThan(0.97)
})

test('keeps the last forecast when the network drops, and says when it is old', async () => {
  vi.useFakeTimers()
  const seen: WeatherState[] = []
  const place = { name: 'Here', latitude: 1, longitude: 2 }
  const fetcher = vi.fn(async () => parseForecast(sample()))
  const service = new WeatherService((state) => seen.push(state), fetcher)
  service.configure(place, 'fahrenheit')
  await vi.advanceTimersByTimeAsync(0)
  expect(seen.map((s) => s.state)).toEqual(['loading', 'ready'])

  fetcher.mockRejectedValue(new Error('offline'))
  await vi.advanceTimersByTimeAsync(20 * 60_000)
  expect(seen.at(-1)).toMatchObject({ state: 'ready', stale: false })
  await vi.advanceTimersByTimeAsync(60 * 60_000)
  expect(seen.at(-1)).toMatchObject({ state: 'ready', stale: true })
  service.stop()
})

test('a slow answer for the old place never replaces the new one', async () => {
  const seen: WeatherState[] = []
  const answers: ((value: ReturnType<typeof parseForecast>) => void)[] = []
  const service = new WeatherService(
    (state) => seen.push(state),
    () => new Promise((resolve) => answers.push(resolve))
  )
  service.configure({ name: 'Old', latitude: 1, longitude: 1 }, 'celsius')
  service.configure({ name: 'New', latitude: 2, longitude: 2 }, 'celsius')
  answers[1]({ ...parseForecast(sample()), temperature: 2 })
  await Promise.resolve()
  answers[0]({ ...parseForecast(sample()), temperature: 1 })
  await new Promise((done) => setTimeout(done, 5))
  expect(seen.at(-1)).toMatchObject({ state: 'ready', weather: { temperature: 2 } })
  service.stop()
})
