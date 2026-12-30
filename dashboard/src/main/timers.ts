import { randomUUID } from 'node:crypto'
import type { Timer, TimerPatch, TimersState } from '../shared/types'

export const LONGEST_TIMER = 24 * 3600
const MOST_TIMERS = 12
/** After this long, nobody is home. It goes quiet, but stays on screen. */
const RING_MS = 10 * 60_000
/** Look at the clock at least this often, because it can jump, and this computer can sleep. */
const CHECK_MS = 15_000

/** Timers live here, not in Home Assistant, so they ring whatever else is down. */
export class Timers {
  state: TimersState
  private alarm: NodeJS.Timeout | undefined

  constructor(
    saved: Timer[],
    private readonly events: { onSave: (timers: Timer[]) => void; onChange: (state: TimersState) => void }
  ) {
    this.state = settle(saved)
  }

  /** Separate from creating it, so a timer that ended while the display was off can ring once there's a screen. */
  begin(): void {
    this.update(this.state.timers)
  }

  start(seconds: number, label: string | null = null): Timer {
    if (this.state.timers.length >= MOST_TIMERS) throw new Error(`That's ${MOST_TIMERS} timers already. Stop one first.`)
    const length = check(seconds)
    const timer: Timer = {
      id: randomUUID(),
      label: label?.trim().slice(0, 40) || null,
      length,
      state: 'running',
      endsAt: Date.now() + length * 1000,
      left: null
    }
    this.update([...this.state.timers, timer])
    return timer
  }

  /** False when there's no such timer, which happens when it was just stopped somewhere else. */
  change(id: string, { paused, add }: TimerPatch): boolean {
    const now = Date.now()
    return this.replace(id, (timer) => {
      let next = timer
      if (add !== undefined) {
        next =
          timer.state === 'done'
            ? { ...timer, state: 'running', length: check(add), endsAt: now + add * 1000 }
            : {
                ...timer,
                length: check(timer.length + add),
                endsAt: timer.endsAt && timer.endsAt + add * 1000,
                left: timer.left && timer.left + add
              }
      }
      if (paused === true && next.state === 'running') {
        return { ...next, state: 'paused', left: Math.ceil((next.endsAt! - now) / 1000), endsAt: null }
      }
      if (paused === false && next.state === 'paused') {
        return { ...next, state: 'running', endsAt: now + next.left! * 1000, left: null }
      }
      return next
    })
  }

  stop(id: string): boolean {
    return this.replace(id, () => null)
  }

  dispose(): void {
    clearTimeout(this.alarm)
  }

  private replace(id: string, change: (timer: Timer) => Timer | null): boolean {
    const timer = this.state.timers.find((one) => one.id === id)
    if (!timer) return false
    const next = change(timer)
    this.update(this.state.timers.flatMap((one) => (one === timer ? (next ?? []) : one)))
    return true
  }

  private update(timers: Timer[]): void {
    this.state = settle(timers)
    this.events.onSave(this.state.timers)
    this.events.onChange(this.state)
    this.wait()
  }

  private wait(): void {
    clearTimeout(this.alarm)
    const now = Date.now()
    const moments = this.state.timers
      .flatMap(({ state, endsAt }) => (endsAt === null ? [] : state === 'done' ? endsAt + RING_MS : endsAt))
      .filter((moment) => moment > now)
    if (!moments.length) return
    this.alarm = setTimeout(
      () => {
        const next = settle(this.state.timers)
        if (JSON.stringify(next) === JSON.stringify(this.state)) this.wait()
        else this.update(next.timers)
      },
      Math.min(CHECK_MS, Math.min(...moments) - now)
    )
  }
}

/** Works out from the clock which timers are done, and whether that's recent enough to ring. */
function settle(timers: Timer[]): TimersState {
  const now = Date.now()
  const settled = timers.map((timer): Timer =>
    timer.state === 'running' && timer.endsAt! <= now ? { ...timer, state: 'done' } : timer
  )
  return { timers: settled, ringing: settled.some(({ state, endsAt }) => state === 'done' && now - endsAt! < RING_MS) }
}

function check(seconds: number): number {
  if (!Number.isInteger(seconds) || seconds < 1) throw new Error('A timer needs at least one second.')
  if (seconds > LONGEST_TIMER) throw new Error('A timer can run for up to 24 hours.')
  return seconds
}
