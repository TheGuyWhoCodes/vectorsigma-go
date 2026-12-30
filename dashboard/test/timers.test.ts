import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Display, type DisplayHost } from '../src/main/display'
import { Timers } from '../src/main/timers'
import { countdown, secondsLeft, spell, timerName } from '../src/shared/time'
import type { Settings, Timer, TimersState } from '../src/shared/types'

let saved: Timer[]
let seen: TimersState[]
let timers: Timers
const open = (from: Timer[] = []) => {
  const next = new Timers(from, { onSave: (list) => (saved = structuredClone(list)), onChange: (state) => seen.push(state) })
  next.begin()
  return next
}
const states = () => timers.state.timers.map(({ state }) => state)
const wait = (seconds: number) => vi.advanceTimersByTime(seconds * 1000)

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-05T18:00:00') })
  seen = []
  timers = open()
})
afterEach(() => {
  timers.dispose()
  vi.useRealTimers()
})

test('counts down, rings on time, and goes quiet after ten minutes', () => {
  timers.start(600, 'pasta')
  wait(599)
  expect(states()).toEqual(['running'])
  expect(secondsLeft(timers.state.timers[0], Date.now())).toBe(1)
  wait(1)
  expect(states()).toEqual(['done'])
  expect(seen.at(-1)!.ringing).toBe(true)
  wait(599)
  expect(timers.state.ringing).toBe(true)
  wait(1)
  expect(seen.at(-1)).toMatchObject({ ringing: false, timers: [{ label: 'pasta', state: 'done' }] })
  timers.stop(timers.state.timers[0].id)
  expect(seen.at(-1)).toEqual({ ringing: false, timers: [] })
})

test('pauses, takes more time, and starts again after ringing', () => {
  const { id } = timers.start(300)
  wait(100)
  timers.change(id, { paused: true })
  wait(5_000)
  expect(timers.state.timers[0]).toMatchObject({ state: 'paused', left: 200, endsAt: null })
  timers.change(id, { add: 60 })
  timers.change(id, { paused: false })
  expect(timers.state.timers[0]).toMatchObject({ state: 'running', length: 360, endsAt: Date.now() + 260_000, left: null })
  wait(260)
  expect(states()).toEqual(['done'])
  timers.change(id, { add: 60 })
  expect(seen.at(-1)).toMatchObject({ ringing: false, timers: [{ state: 'running', length: 60 }] })
  wait(60)
  expect(timers.state.ringing).toBe(true)
  expect(timers.change('gone', { add: 5 })).toBe(false)
  expect(timers.stop('gone')).toBe(false)
})

test('survives a restart, and rings for what ended meanwhile', () => {
  timers.start(600, 'pasta')
  timers.start(3600, 'roast')
  timers.dispose()
  // Off for eleven and a half minutes, so the pasta ended a minute and a half ago.
  vi.setSystemTime(Date.now() + 690_000)
  seen = []
  timers = open(saved)
  expect(seen[0]).toMatchObject({ ringing: true, timers: [{ label: 'pasta', state: 'done' }, { label: 'roast', state: 'running' }] })
  timers.dispose()
  // Off for hours. Say so, but don't make a noise about it.
  vi.setSystemTime(Date.now() + 5 * 3_600_000)
  timers = open(saved)
  expect(states()).toEqual(['done', 'done'])
  expect(timers.state.ringing).toBe(false)
})

test('notices when the clock jumps ahead, as after sleeping', () => {
  timers.start(3600)
  vi.setSystemTime(Date.now() + 3_600_000)
  wait(15)
  expect(timers.state.ringing).toBe(true)
})

test('refuses nonsense', () => {
  for (const length of [0, -5, 1.5, NaN, 86_401]) expect(() => timers.start(length)).toThrow()
  const { id } = timers.start(86_400)
  expect(() => timers.change(id, { add: 60 })).toThrow('24 hours')
  for (let i = 1; i < 12; i++) timers.start(60)
  expect(() => timers.start(60)).toThrow('12 timers')
})

test('puts time into words', () => {
  expect([spell(5400), spell(61), spell(3600), spell(0)]).toEqual(['1 hour, 30 minutes', '1 minute, 1 second', '1 hour', '0 seconds'])
  expect([countdown(5), countdown(572), countdown(3910)]).toEqual(['0:05', '9:32', '1:05:10'])
  expect(timerName(timers.start(600, 'garlic bread'))).toBe('Garlic bread')
  expect(timerName(timers.start(600))).toBe('10 minutes')
})

function kitchen() {
  let settings = { volume: 60, brightness: 50 } as Settings
  const host = {
    getSettings: () => settings,
    saveSettings: vi.fn((patch) => void (settings = { ...settings, ...patch })),
    changeSystem: vi.fn(async () => {}),
    show: vi.fn(),
    weather: () => 'no-place' as const,
    timers
  } satisfies DisplayHost
  const display = new Display(host)
  return { host, say: async (text: string) => (await display.handle(text))?.text, handle: (text: string) => display.handle(text), settings: () => settings }
}

test('volume, brightness, views and switches', async () => {
  const { host, say, handle, settings } = kitchen()
  expect(await handle('Turn it down')).toEqual({ text: 'Volume 50%', speak: false })
  expect(await say('Volume 3')).toBe('Volume 30%')
  expect(await say('Mute')).toBe('Sound off')
  expect(await say('Unmute')).toBe('Volume 30%')
  expect(await say('Set the volume to 95 percent')).toBe('Volume 95%')
  expect(await say('Louder')).toBe('Volume 100%')
  expect(await say('Dim the screen a lot')).toBe('Brightness 25%')
  expect(await say('Set the brightness to zero')).toBe('Brightness 10%')
  expect(settings()).toEqual({ volume: 100, brightness: 10 })
  expect(await say('Show me the lights')).toBeNull()
  expect(await say('Show me the weather')).toMatch('Settings')
  expect(host.show.mock.calls).toEqual([['lights']])
  expect(await say('Go to sleep')).toBeNull()
  expect(await say('Mute the mic')).toBeNull()
  expect(host.changeSystem.mock.calls).toEqual([[{ screenOn: false }], [{ micMuted: true }]])
  expect(await handle('Turn down the TV')).toBeNull()
  host.changeSystem.mockRejectedValueOnce(new Error("The device wouldn't do that."))
  expect(await say('Screen off')).toMatch("wouldn't")
})

test('timers by voice', async () => {
  const { say, handle } = kitchen()
  // With no timers, this could be about anything.
  expect(await handle('How much time is left?')).toBeNull()
  expect(await say('How much time is left on the timer?')).toBe('There are no timers.')
  expect(await handle('Set a timer for ten minutes')).toEqual({ text: '10 minutes, starting now.', speak: true })
  wait(60)
  expect(await say('How much time is left?')).toBe('9 minutes left.')
  expect(await say('Set a timer for the eggs for 7 minutes')).toBe('Eggs, 7 minutes, starting now.')
  expect(await say('Check my timers')).toBe('10 minutes: 9 minutes left. Eggs: 7 minutes left.')
  expect(await say('Cancel the timer')).toBe("Which one? There's 10 minutes and eggs.")
  expect(await say('Cancel the pasta timer')).toBe("There's no timer for pasta. There's 10 minutes and eggs.")
  expect(await say('Pause the egg timer')).toBe('Timer for eggs paused.')
  expect(await say('Resume the egg timer')).toBe('Timer for eggs running again.')
  expect(await say('Add two minutes to the egg timer')).toBe('Added. 9 minutes left.')
  expect(await say('Cancel the 10 minute timer')).toBe('10 minute timer canceled.')
  wait(540)
  expect(timers.state.ringing).toBe(true)
  // "The timer" and "stop" mean the one making noise.
  expect(await say('Set a timer for an hour')).toBe('1 hour, starting now.')
  expect(await say('Give me one more minute')).toBe('1 minute more.')
  expect(timers.state.ringing).toBe(false)
  wait(60)
  expect(await say('Stop')).toBeNull()
  expect(timers.state.timers.map(({ length }) => length)).toEqual([3600])
  expect(await say('Cancel all timers')).toBe('1 hour timer canceled.')
  expect(timers.state.timers).toEqual([])
})

test('asks how long, and takes the answer', async () => {
  const { say, handle } = kitchen()
  expect(await handle('Ten minutes')).toBeNull()
  expect(await say('Set a timer')).toBe('For how long?')
  expect(await say('Ten minutes')).toBe('10 minutes, starting now.')
  expect(await handle('Ten minutes')).toBeNull()
  await say('Set a timer')
  wait(61)
  expect(await handle('Five minutes')).toBeNull()
})
