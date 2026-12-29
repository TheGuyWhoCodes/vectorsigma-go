import type { Place, Units, Weather, WeatherState } from '../shared/types'

const REFRESH_MS = 15 * 60_000
const RETRY_MS = 60_000
/** Past this, the screen says that the forecast is old. */
const STALE_MS = 60 * 60_000

interface Forecast {
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number }
  hourly: {
    time: number[]
    temperature_2m: number[]
    precipitation_probability: (number | null)[]
    weather_code: number[]
  }
  daily: {
    time: number[]
    weather_code: number[]
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    precipitation_probability_max: (number | null)[]
    sunrise: number[]
    sunset: number[]
  }
}

export function parseForecast(data: Forecast, now = Date.now()): Weather {
  const { current, hourly, daily } = data
  return {
    temperature: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    code: current.weather_code,
    hours: hourly.time.map((time, i) => ({
      time: time * 1000,
      temperature: hourly.temperature_2m[i],
      rainChance: hourly.precipitation_probability[i] ?? 0,
      code: hourly.weather_code[i]
    })),
    days: daily.time.map((time, i) => ({
      time: time * 1000,
      high: daily.temperature_2m_max[i],
      low: daily.temperature_2m_min[i],
      rainChance: daily.precipitation_probability_max[i] ?? 0,
      code: daily.weather_code[i],
      sunrise: daily.sunrise[i] * 1000,
      sunset: daily.sunset[i] * 1000
    })),
    fetchedAt: now
  }
}

export async function fetchForecast(place: Place, units: Units): Promise<Weather> {
  const query = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'temperature_2m,apparent_temperature,weather_code',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    temperature_unit: units,
    timezone: 'auto',
    timeformat: 'unixtime',
    // Yesterday's sunset and tomorrow's sunrise are needed to draw the night.
    past_days: '1',
    forecast_days: '6'
  })
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`, {
    signal: AbortSignal.timeout(15_000)
  })
  if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`)
  return parseForecast((await response.json()) as Forecast)
}

export async function searchPlaces(name: string): Promise<Place[]> {
  if (name.trim().length < 2) return []
  const query = new URLSearchParams({ name: name.trim(), count: '6', language: 'en', format: 'json' })
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${query}`, {
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new Error("Couldn't search for places. Check the internet connection.")
  const { results = [] } = (await response.json()) as {
    results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[]
  }
  return results.map((r) => ({
    name: [r.name, r.admin1, r.country].filter((part, i, all) => part && all.indexOf(part) === i).join(', '),
    latitude: r.latitude,
    longitude: r.longitude
  }))
}

/** Keeps a forecast fresh, and holds on to the last good one when the network drops. */
export class WeatherService {
  state: WeatherState = { state: 'no-place' }
  private last: Weather | null = null
  private timer: NodeJS.Timeout | undefined
  private run = 0

  constructor(
    private readonly emit: (state: WeatherState) => void,
    private readonly fetcher = fetchForecast
  ) {}

  configure(place: Place | null, units: Units): void {
    this.stop()
    this.last = null
    if (!place) return this.set({ state: 'no-place' })
    this.set({ state: 'loading' })
    void this.refresh(place, units, this.run)
  }

  stop(): void {
    this.run++
    clearTimeout(this.timer)
  }

  private async refresh(place: Place, units: Units, run: number): Promise<void> {
    let wait = REFRESH_MS
    try {
      const weather = await this.fetcher(place, units)
      if (run !== this.run) return
      this.last = weather
      this.set({ state: 'ready', weather, stale: false })
    } catch {
      if (run !== this.run) return
      wait = RETRY_MS
      this.set(
        this.last
          ? { state: 'ready', weather: this.last, stale: Date.now() - this.last.fetchedAt > STALE_MS }
          : { state: 'error', message: "Can't reach the weather service. Trying again in a minute." }
      )
    }
    this.timer = setTimeout(() => void this.refresh(place, units, run), wait)
  }

  private set(state: WeatherState): void {
    this.state = state
    this.emit(state)
  }
}
