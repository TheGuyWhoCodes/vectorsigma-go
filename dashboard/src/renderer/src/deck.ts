import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'

/** How far a finger moves before it counts as a swipe rather than a tap. */
const SLOP = 10
/** The part of the screen's width that views fill. The rest is the clock's strip. */
const VIEW_WIDTH = 0.85

/** Which way a finger is heading, once that's clear. */
export function axisOf(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.hypot(dx, dy) < SLOP) return null
  return Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
}

/** Pages per second that make a swipe a flick. */
const FLICK = 0.4

/** The page to land on when a swipe ends: wherever a flick was heading, or else the nearest. One step at most. */
export function landing(from: number, position: number, speed: number, last: number): number {
  const target = speed > FLICK ? Math.ceil(position) : speed < -FLICK ? Math.floor(position) : Math.round(position)
  return Math.max(0, Math.min(last, Math.max(from - 1, Math.min(from + 1, target))))
}

/** Pulling past either end gives a little, then holds. */
export function resist(position: number, last: number): number {
  if (position < 0) return position * 0.12
  if (position > last) return last + (position - last) * 0.2
  return position
}

interface Drag {
  id: number
  x: number
  y: number
  from: number
  position: number
  axis: 'x' | 'y' | null
  trail: { time: number; position: number }[]
}

/**
 * The home screen and its views, side by side. Page 0 is home.
 *
 * Positions change on every frame, so they're CSS variables on the stage and not
 * React state: --position is the page on screen, --fold is how far the clock has
 * folded into its strip, and --talk is how far a conversation has come in.
 */
export function useDeck(stage: RefObject<HTMLElement | null>, last: number, talking: boolean) {
  const [page, setPage] = useState(0)
  const position = useRef({ at: 0, speed: 0, target: 0 })
  const talk = useRef({ at: 0, speed: 0, target: 0 })
  const drag = useRef<Drag | null>(null)
  const frame = useRef(0)
  const swiped = useRef(false)
  const live = useRef({ last, talking })
  live.current = { last, talking }

  const paint = useCallback(() => {
    const style = stage.current?.style
    if (!style) return
    const at = position.current.at
    const talkAt = Math.max(0, Math.min(1, talk.current.at))
    style.setProperty('--position', at.toFixed(4))
    style.setProperty('--fold', Math.max(talkAt, Math.min(1, at)).toFixed(4))
    style.setProperty('--talk', talkAt.toFixed(4))
  }, [])

  const animate = useCallback(() => {
    cancelAnimationFrame(frame.current)
    const jump = matchMedia('(prefers-reduced-motion: reduce)').matches
    let before = performance.now()
    const step = (time: number) => {
      const seconds = Math.min(0.05, Math.max(0, time - before) / 1000)
      before = time
      const moving = [drag.current?.axis === 'x' ? null : position.current, talk.current].filter((spring) => {
        if (!spring) return false
        for (let i = 0; i < 4; i++) {
          spring.speed += ((spring.target - spring.at) * 230 - spring.speed * 29) * (seconds / 4)
          spring.at += spring.speed * (seconds / 4)
        }
        const settled = Math.abs(spring.target - spring.at) < 0.0005 && Math.abs(spring.speed) < 0.005
        if (settled || jump) Object.assign(spring, { at: spring.target, speed: 0 })
        return !settled && !jump
      })
      paint()
      if (moving.length) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }, [])

  const go = useCallback((to: number) => {
    const target = Math.max(0, Math.min(live.current.last, to))
    position.current.target = target
    setPage(target)
    animate()
  }, [])

  useEffect(() => {
    talk.current.target = talking ? 1 : 0
    animate()
  }, [talking])

  // Views can go away, for example when lights are hidden in Settings.
  useEffect(() => {
    if (position.current.target > last) go(last)
  }, [last])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const onPointerDown = (event: PointerEvent) => {
    swiped.current = false
    if (event.button !== 0 || !event.isPrimary || live.current.talking) return
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      from: position.current.target,
      position: position.current.at,
      axis: null,
      trail: []
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current
    if (!now || event.pointerId !== now.id) return
    const dx = event.clientX - now.x
    if (!now.axis) {
      now.axis = axisOf(dx, event.clientY - now.y)
      if (now.axis !== 'x') return
      // From here on this is a swipe, whatever it started on.
      event.currentTarget.setPointerCapture(now.id)
      swiped.current = true
      // Start from under the finger, without a jump.
      now.x = event.clientX
      now.position = position.current.at
      return
    }
    if (now.axis !== 'x') return
    const next = resist(now.position - dx / (window.innerWidth * VIEW_WIDTH), live.current.last)
    position.current.at = next
    position.current.speed = 0
    now.trail = [...now.trail.filter(({ time }) => event.timeStamp - time < 90), { time: event.timeStamp, position: next }]
    paint()
  }

  const onPointerUp = (event: PointerEvent) => {
    const now = drag.current
    if (!now || event.pointerId !== now.id) return
    drag.current = null
    if (now.axis !== 'x') return
    const recent = now.trail.filter(({ time }) => event.timeStamp - time < 90)
    const seconds = recent.length > 1 ? (recent.at(-1)!.time - recent[0].time) / 1000 : 0
    const speed = seconds > 0 ? (recent.at(-1)!.position - recent[0].position) / seconds : 0
    position.current.speed = speed
    go(event.type === 'pointercancel' ? now.from : landing(now.from, position.current.at, speed, live.current.last))
  }

  /** Letting go of a swipe over a button shouldn't press it. */
  const onClickCapture = (event: MouseEvent) => {
    if (!swiped.current) return
    swiped.current = false
    event.stopPropagation()
    event.preventDefault()
  }

  // Two fingers on a trackpad arrive as scrolling, which keeps coasting after they lift.
  useEffect(() => {
    const element = stage.current
    if (!element) return
    let from = 0
    let state: 'ready' | 'moving' | 'coasting' = 'ready'
    let slowest = 0
    let timer = 0
    const rest = () => {
      if (state === 'moving') go(landing(from, position.current.at, 0, live.current.last))
      state = 'ready'
    }
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || live.current.talking || drag.current) return
      event.preventDefault()
      clearTimeout(timer)
      timer = window.setTimeout(rest, 110)
      const push = Math.abs(event.deltaX)
      if (state === 'coasting') {
        // A fresh swipe speeds up again. Coasting only slows down.
        if (push > slowest * 2 + 12) state = 'ready'
        else {
          slowest = Math.min(slowest, push)
          return
        }
      }
      if (state === 'ready') {
        state = 'moving'
        from = position.current.target
        cancelAnimationFrame(frame.current)
      }
      const width = window.innerWidth * VIEW_WIDTH
      position.current.at = resist(position.current.at + event.deltaX / width, live.current.last)
      position.current.speed = 0
      paint()
      const moved = position.current.at - from
      const next = from + Math.sign(moved)
      if (Math.abs(moved) > 0.22 && next >= 0 && next <= live.current.last) {
        state = 'coasting'
        slowest = push
        go(next)
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      element.removeEventListener('wheel', onWheel)
      clearTimeout(timer)
    }
  }, [])

  return {
    page,
    go,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onClickCapture }
  }
}
