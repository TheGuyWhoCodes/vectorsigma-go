import type { HomeState, Light } from '@shared/types'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { axisOf } from '../deck'
import { plainError } from '../hooks'

/** More lights than this go on another view. */
export const LIGHTS_PER_VIEW = 10

interface Props {
  title: string
  home: HomeState
  lights: Light[]
  onSettings: () => void
}

export function LightsView({ title, home, lights, onSettings }: Props) {
  const [problem, setProblem] = useState('')
  const lit = lights.filter((light) => light.on && light.available)
  const { status } = home

  useEffect(() => {
    if (!problem) return
    const timer = setTimeout(() => setProblem(''), 6_000)
    return () => clearTimeout(timer)
  }, [problem])

  const change = (id: string, to: { on: boolean; brightness?: number }) =>
    window.dashboard.setLight(id, to).catch((error) => setProblem(plainError(error)))

  const note = {
    demo: 'These are pretend lights',
    connecting: 'Connecting to Home Assistant',
    connected: lights.length ? (lit.length ? `${lit.length} of ${lights.length} on` : 'All off') : '',
    error: status.state === 'error' ? status.message : ''
  }[status.state]

  return (
    <>
      <header>
        <h1>{title}</h1>
        <p role="status">{problem || note}</p>
        {(status.state === 'demo' || status.state === 'error') && (
          <button type="button" className="soft" onClick={onSettings}>
            {status.state === 'demo' ? 'Connect Home Assistant' : 'Open Settings'}
          </button>
        )}
        {lit.length > 0 && (
          <button type="button" className="soft" onClick={() => lit.forEach((light) => change(light.id, { on: false }))}>
            Turn all off
          </button>
        )}
      </header>
      {lights.length ? (
        <div className="lights" style={{ '--columns': lights.length > 5 ? Math.ceil(lights.length / 2) : lights.length }}>
          {lights.map((light) => (
            <LightTile key={light.id} light={light} onChange={(to) => change(light.id, to)} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <p>{status.state === 'connected' ? 'No lights to show yet.' : 'Your lights will show here once Home Assistant answers.'}</p>
          {status.state === 'connected' && (
            <button type="button" className="soft" onClick={onSettings}>
              Choose lights
            </button>
          )}
        </div>
      )}
    </>
  )
}

/** Tap to switch a light. Slide up or down to dim it. Sideways belongs to the swipe between views. */
function LightTile({ light, onChange }: { light: Light; onChange: (to: { on: boolean; brightness?: number }) => void }) {
  /** What the person asked for, shown until Home Assistant catches up. */
  const [wanted, setWanted] = useState<number | null>(null)
  const drag = useRef<{ x: number; y: number; from: number; dimming: boolean; height: number } | null>(null)
  const sent = useRef(0)
  const level = wanted ?? light.brightness

  useEffect(() => {
    if (wanted === null || drag.current) return
    const timer = setTimeout(() => setWanted(null), Math.abs(wanted - light.brightness) <= 1 ? 0 : 3_000)
    return () => clearTimeout(timer)
  }, [wanted, light.brightness])

  const apply = (next: number, final: boolean) => {
    const value = Math.max(0, Math.min(100, Math.round(next)))
    setWanted(value)
    const now = Date.now()
    if (!final && now - sent.current < 200) return
    sent.current = now
    onChange(value === 0 ? { on: false } : { on: true, ...(light.dimmable ? { brightness: value } : {}) })
  }

  const toggle = () => {
    if (level > 0) return apply(0, true)
    // Home Assistant brings a light back at its last brightness.
    onChange({ on: true })
  }

  const down = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary) return
    drag.current = { x: event.clientX, y: event.clientY, from: level, dimming: false, height: event.currentTarget.clientHeight }
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    const start = drag.current
    if (!start) return
    if (!start.dimming) {
      const axis = axisOf(event.clientX - start.x, event.clientY - start.y)
      if (!axis) return
      if (axis === 'x' || !light.dimmable) {
        drag.current = null
        return
      }
      start.dimming = true
      start.y = event.clientY
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    apply(start.from + ((start.y - event.clientY) / start.height) * 100, false)
  }
  const up = () => {
    const start = drag.current
    drag.current = null
    if (!start) return
    if (start.dimming) apply(level, true)
    else toggle()
  }
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowUp: 10, ArrowDown: -10 }[event.key]
    if (step && light.dimmable) apply(level + step, true)
    else if (event.key === 'Enter' || event.key === ' ') toggle()
    else return
    event.preventDefault()
  }

  const state = !light.available ? 'Not responding' : level === 0 ? 'Off' : light.dimmable ? `${level}%` : 'On'
  const label = (
    <>
      <span className="state">{state}</span>
      <span className="name">{light.name}</span>
    </>
  )
  return (
    <button
      type="button"
      className="light"
      disabled={!light.available}
      role={light.dimmable ? 'slider' : 'switch'}
      aria-label={light.name}
      aria-orientation={light.dimmable ? 'vertical' : undefined}
      aria-valuemin={light.dimmable ? 0 : undefined}
      aria-valuemax={light.dimmable ? 100 : undefined}
      aria-valuenow={light.dimmable ? level : undefined}
      aria-valuetext={light.dimmable ? state : undefined}
      aria-checked={light.dimmable ? undefined : level > 0}
      style={{ '--level': light.dimmable ? level : level && 100, '--bulb': light.color ?? 'var(--lamp)' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        drag.current = null
        setWanted(null)
      }}
      onKeyDown={keys}
    >
      <span className="label">{label}</span>
      {/* The same words in dark ink, showing only where the light has filled the tile. */}
      <span className="label fill" aria-hidden="true">
        {label}
      </span>
      {light.dimmable && level > 0 && <span className="grip" />}
    </button>
  )
}
