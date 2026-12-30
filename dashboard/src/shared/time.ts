import type { Timer } from './types'

/** "1 hour, 5 minutes" for reading and for saying. */
export function spell(seconds: number): string {
  const parts = [
    [Math.floor(seconds / 3600), 'hour'],
    [Math.floor((seconds % 3600) / 60), 'minute'],
    [seconds % 60, 'second']
  ] as const
  return parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? '' : 's'}`).join(', ') || '0 seconds'
}

/** "9:32" or "1:05:10". */
export function countdown(seconds: number): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** Whole seconds to go. The last one counts until it's over. */
export const secondsLeft = ({ left, endsAt }: Timer, now: number): number =>
  left ?? Math.max(0, Math.ceil((endsAt! - now) / 1000))

/** What to call it: what it's for, or how long it is. */
export const timerName = ({ label, length }: Timer): string =>
  label ? label[0].toUpperCase() + label.slice(1) : spell(length)
