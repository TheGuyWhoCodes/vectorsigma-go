import { useEffect, useState } from 'react'

/** Loads a value, then follows its updates. */
export function useLive<T>(get: () => Promise<T>, follow: (listener: (value: T) => void) => () => void): T | null {
  const [value, setValue] = useState<T | null>(null)
  useEffect(() => {
    let updated = false
    const stop = follow((next) => {
      updated = true
      setValue(next)
    })
    // An update that arrives first is newer than the answer to this.
    void get().then((first) => {
      if (!updated) setValue(first)
    })
    return stop
  }, [])
  return value
}

/** The time, updated as each minute turns. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: number
    const tick = () => {
      setNow(Date.now())
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20)
    }
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20)
    return () => clearTimeout(timer)
  }, [])
  return now
}

/** Electron wraps errors in its own words. Keep only ours. */
export function plainError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  return text.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')
}

/** The time, a few times a second while something is counting down. */
export function useTick(running: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    setNow(Date.now())
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [running])
  return Math.max(now, Date.now() - 200)
}
