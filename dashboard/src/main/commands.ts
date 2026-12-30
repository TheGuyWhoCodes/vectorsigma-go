import type { ViewName } from '../shared/types'

/** What someone can tell the display itself. Everything else belongs to the house or the assistant. */
export type Command =
  | { do: 'volume' | 'brightness'; to: number }
  | { do: 'volume' | 'brightness'; by: number }
  | { do: 'unmute' }
  | { do: 'mic-off' }
  | { do: 'screen'; on: boolean }
  | { do: 'show'; view: ViewName }
  | { do: 'stop' }
  | { do: 'timer'; seconds: number; label: string | null }
  | { do: 'timer-needs-length' }
  | { do: 'timer-cancel' | 'timer-pause' | 'timer-resume' | 'timer-left'; which: TimerWords }
  | { do: 'timer-add'; seconds: number; which: TimerWords }

/** How someone picks a timer out: by its name, by its length, all of them, or not at all. */
export interface TimerWords {
  label?: string
  seconds?: number
  all?: boolean
}

const SMALL = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'
]
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const UNIT = { hour: 3600, hr: 3600, minute: 60, min: 60, second: 1, sec: 1 } as const

/** Lowercase, no punctuation, digits for numbers, and none of the politeness. */
export function plain(text: string): string {
  const tidy = text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/(\d)\s*%/g, '$1 percent')
    .replace(/(\d+):(\d\d)\b/g, '$1 minutes $2 seconds')
    .replace(/(\d)\.(?=\d)/g, '$1POINT')
    .replace(/[^a-z0-9POINT]+/g, ' ')
    .replace(/POINT/g, '.')
    .replace(new RegExp(`\\b(${TENS.join('|')})(?: (${SMALL.slice(1, 10).join('|')}))?\\b`, 'g'), (_, tens, ones) =>
      String((TENS.indexOf(tens) + 2) * 10 + (ones ? SMALL.indexOf(ones) : 0))
    )
    .replace(new RegExp(`\\b(${SMALL.join('|')})\\b`, 'g'), (word) => String(SMALL.indexOf(word)))
    .trim()
  return tidy
    .replace(/^(?:(?:hey|ok|okay|please|just|can you|could you|would you|will you|i want you to|i need you to) )+/, '')
    .replace(/(?: (?:please|thanks|thank you|now|for me))+$/, '')
}

/** Reads "1 hour and 30 minutes", "2 and a half minutes", "half an hour" or "90 seconds". Null unless it's all length. */
export function seconds(words: string): number | null {
  const text = words
    .replace(/\b(?:a )?half (?:of )?(?:an? )?(hour|minute)\b/g, '0.5 $1')
    .replace(/\b(?:a )?quarter (?:of )?(?:an? )?hour\b/g, '15 minutes')
    .replace(/\b3 quarters of an hour\b/g, '45 minutes')
    .replace(/\ba couple(?: of)?\b/g, '2')
    .replace(/\ban?\b(?= (?:hour|minute|second))/g, '1')
    // "an hour and a half", "2 and a half hours"
    .replace(/(\d+(?:\.\d+)?) (hours?|minutes?) and a half\b/g, (_, n, unit) => `${Number(n) + 0.5} ${unit}`)
    .replace(/(\d+) and a half\b/g, (_, n) => `${Number(n) + 0.5}`)
    .trim()
  const part = /^(\d+(?:\.\d+)?) (hour|hr|minute|min|second|sec)s?(?: and| )*/
  let rest = text
  let total = 0
  while (rest) {
    const found = part.exec(rest)
    if (!found) return null
    total += Number(found[1]) * UNIT[found[2] as keyof typeof UNIT]
    rest = rest.slice(found[0].length)
  }
  return total > 0 ? Math.round(total) : null
}

/** How much "a little" and "a lot" are. */
function step(words: string | undefined): number {
  if (!words) return 10
  const number = /\d+/.exec(words)
  if (number) return Number(number[0])
  return /little|bit|touch|tad/.test(words) ? 5 : 25
}
const AMOUNT = '(?: (a (?:little )?bit|a little|a touch|a tad|a lot|way|by \\d+(?: percent)?))?'

function level(text: string): Command | null {
  const between = (value: number) => Math.max(0, Math.min(100, value))
  let m: RegExpExecArray | null
  const is = (pattern: string) => (m = new RegExp(`^(?:${pattern})$`).exec(text))
  const VOLUME = '(?:the |your )?(?:volume|sound)'
  const SCREEN = '(?:the |your )?(?:screen|display)'
  const LIGHT = '(?:the |your )?(?:(?:screen|display) )?brightness'

  if (
    is(`(?:turn|bring|crank) (up|down) (?:it|${VOLUME})${AMOUNT}`) ||
    is(`(?:turn|bring|crank) (?:it|${VOLUME}) (up|down)${AMOUNT}`) ||
    is(`volume (up|down)${AMOUNT}`)
  ) {
    return { do: 'volume', by: m![1] === 'up' ? step(m![2]) : -step(m![2]) }
  }
  if (is(`(?:raise|increase) ${VOLUME}${AMOUNT}`) || is(`(?:be )?(?:a (?:little|bit|lot) )?louder`)) return { do: 'volume', by: step(m![1]) }
  if (is(`(?:lower|decrease|reduce) ${VOLUME}${AMOUNT}`) || is(`(?:be )?(?:a (?:little|bit|lot) )?(?:quieter|softer)`)) {
    return { do: 'volume', by: -step(m![1]) }
  }
  if (is(`(?:(?:set|turn|change|put) )?${VOLUME}(?: (?:up|down))?(?: to| at)? (\\d+)( percent)?`)) {
    const value = Number(m![1])
    // Without "percent", small numbers are the 1 to 10 of most speakers.
    return { do: 'volume', to: between(m![2] || value > 10 ? value : value * 10) }
  }
  if (is(`(?:set )?${VOLUME}(?: to)? (?:max|maximum|full)|(?:max|maximum|full) volume`)) return { do: 'volume', to: 100 }
  if (is(`(?:set )?${VOLUME}(?: to)? half|half volume`)) return { do: 'volume', to: 50 }
  if (is(`mute(?: (?:yourself|${VOLUME}))?`)) return { do: 'volume', to: 0 }
  if (is(`unmute(?: (?:yourself|${VOLUME}))?`)) return { do: 'unmute' }

  if (is(`(?:turn|bring) (up|down) ${LIGHT}${AMOUNT}`) || is(`(?:turn|bring) ${LIGHT} (up|down)${AMOUNT}`)) {
    return { do: 'brightness', by: m![1] === 'up' ? step(m![2]) : -step(m![2]) }
  }
  if (is(`(?:raise|increase) ${LIGHT}${AMOUNT}`) || is(`brighten ${SCREEN}${AMOUNT}`) || is(`(?:make|turn) ${SCREEN}${AMOUNT} brighter`)) {
    return { do: 'brightness', by: step(m![1]) }
  }
  if (
    is(`(?:lower|decrease|reduce) ${LIGHT}${AMOUNT}`) ||
    is(`dim ${SCREEN}${AMOUNT}`) ||
    is(`(?:make|turn) ${SCREEN}${AMOUNT} (?:dimmer|darker)`)
  ) {
    return { do: 'brightness', by: -step(m![1]) }
  }
  if (is(`(?:(?:set|turn|change) )?(?:${LIGHT}|${SCREEN})(?: (?:up|down))? to (\\d+)(?: percent)?`)) {
    return { do: 'brightness', to: between(Number(m![1])) }
  }
  return null
}

function which(words: string | undefined): TimerWords {
  const text = (words ?? '').replace(/^(?:the|my|that|this|a|an) /, '').trim()
  if (!text || /^(?:the|my|that|this)$/.test(text)) return {}
  if (/^(?:all(?: (?:of )?(?:the|my))?|every)$/.test(text)) return { all: true }
  const length = seconds(text)
  return length ? { seconds: length } : { label: text }
}

function timer(text: string): Command | null {
  let m: RegExpExecArray | null
  const is = (pattern: RegExp) => (m = pattern.exec(text))
  const START = '(?:(?:set|start|create|make|add|begin|give me|i need|put on) )?(?:me )?(?:(?:a|an|another|the|my) )?'
  const NAME = '(?: (?:for|called|named) (?:the |my |a |an )?([a-z][a-z ]*))?'

  if (is(/^(?:add|give me|put) (?:another )?(.+?)(?: more)?(?: (?:to|on) (.*?) ?timer)?$/) && (m![2] !== undefined || /more|another/.test(text))) {
    const words = m![1].replace(/ ?\bmore\b/, '')
    const length = seconds(words) ?? seconds(`1 ${words}`)
    if (length) return { do: 'timer-add', seconds: length, which: which(m![2]) }
  }

  if (is(new RegExp(`^${START}timer$`)) && text !== 'timer') return { do: 'timer-needs-length' }
  // "timer for 10 minutes", "timer for the pasta for 10 minutes", "timer 10 minutes for the pasta"
  if (is(new RegExp(`^${START}timer for (?:the |my )?([a-z][a-z ]*?) for (.+)$`))) {
    const length = seconds(m![2])
    if (length && seconds(m![1]) === null) return { do: 'timer', seconds: length, label: m![1] }
  }
  if (is(new RegExp(`^${START}timer(?: (?:for|of|to))? (.+?)${NAME}$`))) {
    const length = seconds(m![1])
    if (length) return { do: 'timer', seconds: length, label: m![2] ?? null }
  }
  // "10 minute timer", "10 minute pasta timer", "pasta timer for 10 minutes"
  if (is(new RegExp(`^${START}(.+?(?:hour|hr|minute|min|second|sec)s?(?: and a half)?)(?: ([a-z][a-z ]*?))? timer${NAME}$`))) {
    const length = seconds(m![1])
    if (length) return { do: 'timer', seconds: length, label: m![2] ?? m![3] ?? null }
  }
  if (is(new RegExp(`^${START}([a-z][a-z ]*?) timer for (.+)$`))) {
    const length = seconds(m![2])
    if (length) return { do: 'timer', seconds: length, label: m![1] }
  }

  if (is(/^(?:cancel|stop|delete|clear|remove|end|turn off|kill|dismiss) (.*?) ?timers?$/)) return { do: 'timer-cancel', which: which(m![1]) }
  if (is(/^pause (.*?) ?timers?$/)) return { do: 'timer-pause', which: which(m![1]) }
  if (is(/^(?:resume|unpause|continue|restart) (.*?) ?timers?$/)) return { do: 'timer-resume', which: which(m![1]) }
  if (
    is(/^how (?:much|long)(?: time)?(?: is|s)?(?: (?:left|remaining))?(?: is| does| do i have)?(?: (?:left|remaining))? (?:on|for|in|until) (.*?) ?timers?(?: (?:have |has )?(?:left|remaining|is done|goes off))?$/) ||
    is(/^(?:whats|check|how is|hows) (.*?) ?timers?(?: at| status)?$/) ||
    is(/^(?:whats left|time left) on (.*?) ?timers?$/) ||
    is(/^how (?:much|long) (?:time )?(?:is |do i have )?(?:left|remaining)$|^time left$/)
  ) {
    return { do: 'timer-left', which: which(m![1]) }
  }
  return null
}

const SHOW = '(?:show|open|go to|switch to|bring up|pull up)(?: me)?(?: the| my)?'

/** Null means it isn't for the display. Matches whole sentences only, so "turn down the TV" goes to the house. */
export function parseCommand(spoken: string): Command | null {
  const text = plain(spoken)
  if (!text || text.length > 120) return null
  if (/^(?:stop|stop it|be quiet|quiet|shush|silence|enough|thats enough|cancel|never ?mind|dismiss)$/.test(text)) return { do: 'stop' }
  if (/^(?:mute|turn off) (?:the |your )?(?:mic|microphone)$|^stop listening$/.test(text)) return { do: 'mic-off' }
  if (/^(?:go to sleep|sleep|good ?night screen|turn off (?:the |your )?(?:screen|display)|turn (?:the |your )?(?:screen|display) off|screen off)$/.test(text)) {
    return { do: 'screen', on: false }
  }
  if (/^(?:wake up|turn on (?:the |your )?(?:screen|display)|turn (?:the |your )?(?:screen|display) on|screen on)$/.test(text)) {
    return { do: 'screen', on: true }
  }
  if (/^(?:go home|go back|home|home screen|back to home)$/.test(text) || new RegExp(`^${SHOW} (?:home|home screen|clock)$`).test(text)) {
    return { do: 'show', view: 'home' }
  }
  const shown = new RegExp(`^${SHOW} (lights?|timers?|weather|forecast)(?: (?:view|screen|page))?$`).exec(text)?.[1]
  if (shown) return { do: 'show', view: shown.startsWith('light') ? 'lights' : shown.startsWith('timer') ? 'timers' : 'weather' }
  return timer(text) ?? level(text)
}
