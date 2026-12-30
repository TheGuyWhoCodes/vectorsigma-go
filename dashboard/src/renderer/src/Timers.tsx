import { countdown, secondsLeft, timerName } from '@shared/time'
import type { Timer } from '@shared/types'
import { useTick } from './hooks'
import { shortTime } from './sky'

const isRunning = ({ state }: Timer) => state === 'running'

/** Whichever ends first comes first. Paused ones wait at the end. */
export const inOrder = (timers: Timer[]) =>
  timers.filter(({ state }) => state !== 'done').sort((a, b) => (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity))

/** Each digit gets the same room, so the others hold still as one changes. */
export function Countdown({ timer, now }: { timer: Timer; now: number }) {
  const text = countdown(secondsLeft(timer, now))
  return (
    <time aria-label={text}>
      {[...text].map((digit, i) => (
        // Counted from the right, so the seconds stay the seconds.
        <span key={i - text.length} className={digit === ':' ? undefined : 'digit'} aria-hidden="true">
          {digit}
        </span>
      ))}
    </time>
  )
}

/** How much is left, from 0 to 1, for the vessel to show. */
export const share = (timer: Timer, now: number) =>
  Math.min(1, Math.max(0, (timer.left ?? (timer.endsAt! - now) / 1000) / timer.length))

/** On the home screen, where the sky is empty. */
export function HomeTimers({ timers, inert, onOpen }: { timers: Timer[]; inert: boolean; onOpen: () => void }) {
  const now = useTick(!inert && timers.some(isRunning))
  const waiting = inOrder(timers)
  if (!waiting.length) return null
  // There's room for three lines above the forecast.
  const shown = waiting.length > 3 ? 2 : 3
  const more = waiting.length - shown
  return (
    <div className="home-timers" inert={inert}>
      {waiting.slice(0, shown).map((timer) => (
        <button
          key={timer.id}
          type="button"
          className={`timer ${timer.state}`}
          aria-label={`${timerName(timer)}, ${timer.state}. Open timers`}
          style={{ '--left': share(timer, now) }}
          onClick={onOpen}
        >
          <span className="drain" />
          <span className="name">{timer.state === 'paused' ? `${timerName(timer)}, paused` : timerName(timer)}</span>
          <Countdown timer={timer} now={now} />
        </button>
      ))}
      {more > 0 && <p className="more">{more} more</p>}
    </div>
  )
}

/** In the strip, so the next one is in sight whatever is open. */
export function NextTimer({ timers, inert, onOpen }: { timers: Timer[]; inert: boolean; onOpen: () => void }) {
  const now = useTick(!inert && timers.some(isRunning))
  const [next] = inOrder(timers)
  if (!next) return null
  return (
    <button type="button" className="next-timer" inert={inert} onClick={onOpen}>
      <span className="name">{next.state === 'paused' ? 'Paused' : next.label ? timerName(next) : 'Timer'}</span>
      <Countdown timer={next} now={now} />
    </button>
  )
}

/** Fills the screen until someone answers it. */
export function TimerDone({ timers }: { timers: Timer[] }) {
  const done = timers.filter(({ state }) => state === 'done')
  if (!done.length) return null
  const names = done.map(timerName)
  const only = done.length === 1 ? done[0] : null
  const title = only ? (only.label ? `${names[0]} ${/[^s]s$/.test(names[0]) ? 'are' : 'is'} done` : "Time's up") : `${done.length} timers done`
  const first = Math.min(...done.map(({ endsAt }) => endsAt!))
  return (
    <section className="timer-done" role="alertdialog" aria-label={title}>
      <h1 className={title.length > 18 ? 'long' : undefined}>{title}</h1>
      <p>
        {only ? (only.label ? timerNameAsLength(only) : names[0]) : names.join(', ')}, at {shortTime(first)}
      </p>
      <div className="choices">
        <button type="button" onClick={() => done.forEach(({ id }) => void window.dashboard.stopTimer(id))}>
          Stop
        </button>
        <button type="button" onClick={() => done.forEach(({ id }) => void window.dashboard.changeTimer(id, { add: 60 }))}>
          1 more minute
        </button>
      </div>
    </section>
  )
}

const timerNameAsLength = (timer: Timer) => timerName({ ...timer, label: null })
