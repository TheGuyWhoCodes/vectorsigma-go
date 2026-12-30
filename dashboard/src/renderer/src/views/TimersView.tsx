import { spell, timerName } from '@shared/time'
import type { Timer } from '@shared/types'
import { useState } from 'react'
import { plainError, useTick } from '../hooks'
import { CloseIcon, PauseIcon, PlayIcon } from '../icons'
import { Countdown, inOrder, share } from '../Timers'

const PRESETS = [1, 5, 10, 15, 30, 60]

export function TimersView({ timers }: { timers: Timer[] }) {
  const now = useTick(timers.some(({ state }) => state === 'running'))
  const [problem, setProblem] = useState('')
  const waiting = inOrder(timers)
  const start = (minutes: number) => {
    setProblem('')
    window.dashboard.startTimer(minutes * 60).catch((error) => setProblem(plainError(error)))
  }
  return (
    <>
      <header>
        <h1>Timers</h1>
        <p role="status">{problem}</p>
      </header>
      {waiting.length ? (
        <ol className={waiting.length > 3 ? 'timers many' : 'timers'}>
          {waiting.map((timer) => {
            const name = timerName(timer)
            const paused = timer.state === 'paused'
            return (
              <li key={timer.id} className={`timer ${timer.state}`} style={{ '--left': share(timer, now) }}>
                <span className="drain" />
                <div className="words">
                  <p>{timer.label && waiting.length <= 3 ? `${name}, ${spell(timer.length)}` : name}</p>
                  <Countdown timer={timer} now={now} />
                </div>
                <button
                  type="button"
                  className="soft"
                  aria-label={`Add a minute to ${name}`}
                  onClick={() => void window.dashboard.changeTimer(timer.id, { add: 60 }).catch((error) => setProblem(plainError(error)))}
                >
                  +1 min
                </button>
                <button
                  type="button"
                  className="soft round"
                  aria-label={`${paused ? 'Resume' : 'Pause'} ${name}`}
                  onClick={() => void window.dashboard.changeTimer(timer.id, { paused: !paused })}
                >
                  {paused ? <PlayIcon /> : <PauseIcon />}
                </button>
                <button type="button" className="soft round" aria-label={`Cancel ${name}`} onClick={() => void window.dashboard.stopTimer(timer.id)}>
                  <CloseIcon />
                </button>
              </li>
            )
          })}
        </ol>
      ) : (
        <div className="timers-empty">
          <strong>Nothing running</strong>
          <p>Say “set a timer for the pasta for nine minutes”, or tap one below.</p>
        </div>
      )}
      <div className="presets">
        <p>Start</p>
        {PRESETS.map((minutes) => (
          <button key={minutes} type="button" className="soft" onClick={() => start(minutes)}>
            {minutes < 60 ? `${minutes} min` : '1 hour'}
          </button>
        ))}
      </div>
    </>
  )
}
