import { LONGEST_TIMER } from './timers'
import type { SettingsPatch, SystemPatch, TimerPatch } from '../shared/types'

/** A request that can't be carried out as sent. Its message is safe to show. */
export class BadRequest extends Error {}

type Check = (value: unknown) => boolean

const text =
  (longest: number, shortest = 0): Check =>
  (value) =>
    typeof value === 'string' && value.trim().length >= shortest && value.length <= longest
const whole =
  (from: number, to: number): Check =>
  (value) =>
    Number.isInteger(value) && (value as number) >= from && (value as number) <= to
const between = (value: unknown, limit: number) => typeof value === 'number' && Math.abs(value) <= limit
const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value)
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

type Fields<T> = Record<keyof T, [Check, string]>
const yesOrNo: [Check, string] = [(value) => typeof value === 'boolean', 'true or false']

const SETTINGS: Fields<SettingsPatch> = {
  name: [text(40, 1), 'up to 40 letters'],
  brightness: [whole(10, 100), 'a whole number from 10 to 100'],
  dimAtNight: yesOrNo,
  volume: [whole(0, 100), 'a whole number from 0 to 100'],
  place: [
    orNull(
      (value) =>
        isObject(value) &&
        Object.keys(value).length === 3 &&
        text(120, 1)(value.name) &&
        between(value.latitude, 90) &&
        between(value.longitude, 180)
    ),
    'null, or a name, latitude and longitude'
  ],
  units: [(value) => value === 'fahrenheit' || value === 'celsius', 'fahrenheit or celsius'],
  pipeline: [orNull(text(100, 1)), 'null, or an assistant id'],
  lights: [
    orNull(
      (value) =>
        Array.isArray(value) && value.length <= 500 && value.every((id) => typeof id === 'string' && /^light\.[a-z0-9_]+$/.test(id))
    ),
    'null, or a list of light ids'
  ],
  homeUrl: [text(200), 'an address'],
  token: [text(1000), 'an access token']
}

const SYSTEM: Fields<SystemPatch> = { micMuted: yesOrNo, screenOn: yesOrNo, bluetooth: yesOrNo }

const time: [Check, string] = [whole(1, LONGEST_TIMER), `a whole number of seconds, up to ${LONGEST_TIMER}`]

export interface NewTimer {
  seconds: number
  label?: string | null
}

const NEW_TIMER: Fields<NewTimer> = { seconds: time, label: [orNull(text(40)), 'null, or up to 40 letters'] }
const TIMER: Fields<TimerPatch> = { paused: yesOrNo, add: time }

function read<T extends object>(input: unknown, fields: Fields<T>): T {
  if (!isObject(input)) throw new BadRequest('Send what to change as a JSON object.')
  for (const [field, value] of Object.entries(input)) {
    if (!Object.hasOwn(fields, field)) throw new BadRequest(`There is nothing called "${field.slice(0, 40)}" to change.`)
    const [check, expected] = fields[field as keyof T]
    if (!check(value)) throw new BadRequest(`"${field}" should be ${expected}.`)
  }
  return input as T
}

export const readSystemPatch = (input: unknown): SystemPatch => read(input, SYSTEM)

export const readTimerPatch = (input: unknown): TimerPatch => read(input, TIMER)

export function readNewTimer(input: unknown): NewTimer {
  const timer = read(input, NEW_TIMER)
  if (timer.seconds === undefined) throw new BadRequest('Send how many seconds it should run.')
  return timer
}

/** Checks settings that came from another device. */
export function readPatch(input: unknown): SettingsPatch {
  const patch = read(input, SETTINGS)
  // Otherwise a phone could send the saved token to an address of its choosing.
  if (patch.homeUrl !== undefined && !patch.token) {
    throw new BadRequest('A new Home Assistant address needs its access token with it.')
  }
  return patch
}
