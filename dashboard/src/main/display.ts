import { secondsLeft, spell, timerName } from '../shared/time'
import type { Settings, SettingsPatch, SystemPatch, Timer, ViewName, WeatherState } from '../shared/types'
import { parseCommand, plain, seconds, type Command, type TimerWords } from './commands'
import type { Timers } from './timers'

/** What to say back. Null text means that the result speaks for itself. */
export interface Reply {
  text: string | null
  /** Out loud too, for things you may not be looking at. */
  speak: boolean
}

export interface DisplayHost {
  getSettings(): Settings
  saveSettings(patch: SettingsPatch): void
  changeSystem(patch: SystemPatch): Promise<void>
  show(view: ViewName): void
  weather(): WeatherState['state']
  timers: Timers
}

const say = (text: string): Reply => ({ text, speak: true })
const note = (text: string): Reply => ({ text, speak: false })
const DONE: Reply = { text: null, speak: false }
const list = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1')
const lower = (name: string) => name[0].toLowerCase() + name.slice(1)
/** "10 minute timer" or "Timer for eggs". */
const called = ({ label, length }: Timer) =>
  label ? `Timer for ${label}` : `${spell(length).replace(/s\b/g, '').replace(/, /g, ' ')} timer`

/** Carries out commands that are about the display itself. */
export class Display {
  private loudBefore = 50
  /** Set after asking how long a timer should be. */
  private askedLength = 0

  constructor(private readonly host: DisplayHost) {}

  /** Null means that this wasn't for the display. */
  async handle(spoken: string): Promise<Reply | null> {
    const text = plain(spoken)
    const answer = Date.now() - this.askedLength < 60_000 ? seconds(text) : null
    this.askedLength = 0
    const command: Command | null = answer ? { do: 'timer', seconds: answer, label: null } : parseCommand(spoken)
    if (!command) return null
    // "How much time is left?" is only about timers when there are some.
    if (command.do === 'timer-left' || command.do === 'timer-add') {
      if (!this.host.timers.state.timers.length && !/timer/.test(text)) return null
    }
    try {
      return await this.run(command)
    } catch (error) {
      return say((error as Error).message)
    }
  }

  private async run(command: Command): Promise<Reply> {
    const { host } = this
    const { volume, brightness } = host.getSettings()
    switch (command.do) {
      case 'volume': {
        const next = Math.max(0, Math.min(100, 'to' in command ? command.to : volume + command.by))
        if (volume > 0) this.loudBefore = volume
        host.saveSettings({ volume: next })
        return note(next ? `Volume ${next}%` : 'Sound off')
      }
      case 'unmute':
        if (volume === 0) host.saveSettings({ volume: this.loudBefore })
        return note(`Volume ${volume || this.loudBefore}%`)
      case 'brightness': {
        const next = Math.max(10, Math.min(100, 'to' in command ? command.to : brightness + command.by))
        host.saveSettings({ brightness: next })
        return note(`Brightness ${next}%`)
      }
      case 'mic-off':
        await host.changeSystem({ micMuted: true })
        return DONE
      case 'screen':
        await host.changeSystem({ screenOn: command.on })
        return DONE
      case 'show':
        if (command.view === 'weather' && host.weather() === 'no-place') return note('Choose where you live in Settings first.')
        host.show(command.view)
        return DONE
      case 'stop':
        for (const { id } of this.done()) host.timers.stop(id)
        return DONE
      case 'timer': {
        const timer = host.timers.start(command.seconds, command.label)
        return say(`${timer.label ? `${timerName(timer)}, ${spell(timer.length)}` : spell(timer.length)}, starting now.`)
      }
      case 'timer-needs-length':
        this.askedLength = Date.now()
        return say('For how long?')
      case 'timer-left':
        return this.left(command.which)
      default:
        return this.change(command)
    }
  }

  private done(): Timer[] {
    return this.host.timers.state.timers.filter(({ state }) => state === 'done')
  }

  private find({ all, label, seconds: length }: TimerWords): Timer[] {
    const { timers } = this.host.timers.state
    if (label) {
      // "The egg timer" finds "eggs", and the other way around.
      const same = (name: string) => plain(name).replace(/s\b/g, '')
      return timers.filter((timer) => timer.label && (` ${same(timer.label)} `.includes(` ${same(label)} `) || ` ${same(label)} `.includes(` ${same(timer.label)} `)))
    }
    if (length) return timers.filter((timer) => timer.length === length)
    // "The timer" is the one that's ringing, if one is.
    return all ? timers : this.done().length ? this.done() : timers
  }

  private missing(which: TimerWords): Reply {
    const { timers } = this.host.timers.state
    if (!timers.length) return say('There are no timers.')
    const wanted = which.label ?? (which.seconds ? spell(which.seconds) : '')
    return say(`There's no timer for ${wanted}. There's ${list(timers.map((timer) => lower(timerName(timer))))}.`)
  }

  private left(which: TimerWords): Reply {
    const found = this.find(which)
    if (!found.length) return this.missing(which)
    const now = Date.now()
    const about = (timer: Timer) =>
      timer.state === 'done' ? 'done' : `${spell(secondsLeft(timer, now))} left${timer.state === 'paused' ? ', paused' : ''}`
    if (found.length === 1) {
      const words = about(found[0])
      return say(found[0].label ? `${timerName(found[0])}, ${words}.` : `${words[0].toUpperCase()}${words.slice(1)}.`)
    }
    return say(found.map((timer) => `${timerName(timer)}: ${about(timer)}.`).join(' '))
  }

  private change(command: Extract<Command, { which: TimerWords }>): Reply {
    const { timers } = this.host
    const found = this.find(command.which)
    if (!found.length) return this.missing(command.which)
    const ringing = found.every(({ state }) => state === 'done')
    if (found.length > 1 && !command.which.all && !(ringing && command.do === 'timer-cancel')) {
      return say(`Which one? There's ${list(found.map((timer) => lower(timerName(timer))))}.`)
    }
    const [first] = found
    const name = found.length > 1 ? 'All timers' : called(first)
    switch (command.do) {
      case 'timer-cancel':
        for (const { id } of found) timers.stop(id)
        return ringing ? DONE : say(`${name} canceled.`)
      case 'timer-pause':
        for (const { id } of found) timers.change(id, { paused: true })
        return say(`${name} paused.`)
      case 'timer-resume':
        for (const { id } of found) timers.change(id, { paused: false })
        return say(`${name} running again.`)
      case 'timer-add': {
        for (const { id } of found) timers.change(id, { add: command.seconds })
        const after = timers.state.timers.find(({ id }) => id === first.id)!
        return say(found.length > 1 || first.state === 'done' ? `${spell(command.seconds)} more.` : `Added. ${spell(secondsLeft(after, Date.now()))} left.`)
      }
      default:
        return this.left(command.which)
    }
  }
}
