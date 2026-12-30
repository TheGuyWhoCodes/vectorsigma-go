import { useEffect, useRef, type FormEvent, type RefObject } from 'react'
import type { Voice } from '../useVoice'

interface Props {
  voice: Voice
  level: RefObject<number>
  onAsk: (text: string) => void
  onDismiss: () => void
}

/** A conversation. It takes the place of whatever view was open, then gives it back. */
export function VoiceView({ voice, level, onAsk, onDismiss }: Props) {
  // Keep the last words while the panel slides away.
  const kept = useRef(voice)
  if (voice.phase !== 'idle') kept.current = voice
  const shown = kept.current
  const over = shown.phase === 'answering' || shown.phase === 'error'
  return (
    <section className="voice" aria-label="Voice" aria-live="polite" inert={voice.phase === 'idle'}>
      {'heard' in shown && shown.phase === 'answering' && shown.heard && <p className="heard">{shown.heard}</p>}
      {shown.phase === 'typing' ? (
        <Typing open={voice.phase === 'typing'} onAsk={onAsk} />
      ) : (
        <p className={words(shown).length > 140 ? 'said long' : 'said'}>{words(shown)}</p>
      )}
      <button type="button" className="soft" onClick={onDismiss}>
        {over ? 'Done' : 'Cancel'}
      </button>
      <Ripple phase={voice.phase} level={level} />
    </section>
  )
}

function Typing({ open, onAsk }: { open: boolean; onAsk: (text: string) => void }) {
  const field = useRef<HTMLInputElement>(null)
  // It stays while the panel slides away, so start afresh each time it opens.
  useEffect(() => {
    if (!open) return
    field.current!.value = ''
    field.current!.focus({ preventScroll: true })
  }, [open])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = field.current!.value.trim()
    if (text) onAsk(text)
  }
  return (
    <form onSubmit={submit}>
      <input ref={field} className="said" aria-label="Type what you'd say" placeholder="Type what you'd say" maxLength={500} />
    </form>
  )
}

function words(voice: Voice): string {
  switch (voice.phase) {
    case 'idle':
    case 'typing':
      return ''
    case 'starting':
      return 'One moment'
    case 'listening':
      return 'Listening'
    case 'thinking':
      return voice.heard || 'Thinking'
    case 'answering':
      return voice.reply
    case 'error':
      return voice.message
  }
}

/** Moves with whoever is talking. */
function Ripple({ phase, level }: { phase: Voice['phase']; level: RefObject<number> }) {
  const path = useRef<SVGPathElement>(null)
  useEffect(() => {
    if (phase === 'idle') return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let shown = 0
    let frame = 0
    const draw = (ms: number) => {
      const seconds = ms / 1000
      const target = {
        starting: 0.04,
        listening: 0.08 + level.current * 0.92,
        thinking: 0.14,
        typing: 0.04,
        answering: 0.42 + 0.18 * Math.sin(seconds * 3.1),
        error: 0
      }[phase]
      shown += (target - shown) * 0.16
      path.current?.setAttribute('d', ripplePath(shown, still ? 0 : seconds))
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [phase])
  return (
    <svg className="ripple" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
      <path ref={path} d={ripplePath(0, 0)} />
    </svg>
  )
}

function ripplePath(level: number, seconds: number): string {
  const points: string[] = []
  for (let x = 0; x <= 1000; x += 10) {
    const wave =
      Math.sin(x / 88 + seconds * 2.6) * 0.42 + Math.sin(x / 47 - seconds * 3.4) * 0.22 + Math.sin(x / 150 + seconds * 1.3) * 0.24
    points.push(`${x} ${(125 - wave * level * 85).toFixed(1)}`)
  }
  return `M${points.join('L')}L1000 200L0 200Z`
}
