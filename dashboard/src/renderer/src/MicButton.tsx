import { useEffect, useRef, type RefObject } from 'react'
import type { Voice } from './useVoice'

interface Props {
  voice: Voice
  muted: boolean
  level: RefObject<number>
  onStart: () => void
  onFinish: () => void
}

/** Always in the same corner, whatever else is on screen. */
export function MicButton({ voice, muted, level, onStart, onFinish }: Props) {
  const listening = voice.phase === 'listening'
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!listening) return
    let frame = 0
    const draw = () => {
      button.current?.style.setProperty('--loud', level.current.toFixed(3))
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      button.current?.style.removeProperty('--loud')
    }
  }, [listening])

  return (
    <button
      ref={button}
      type="button"
      className={muted ? 'mic muted' : 'mic'}
      disabled={voice.phase === 'starting'}
      aria-label={listening ? 'Finish talking' : muted ? 'The microphone is muted' : 'Ask something'}
      onClick={listening ? onFinish : onStart}
    >
      <svg className="line-icon" viewBox="0 0 48 48" aria-hidden="true">
        {listening ? (
          <rect className="solid" x="15" y="15" width="18" height="18" rx="3" />
        ) : (
          <>
            <rect className="solid" x="18" y="6" width="12" height="22" rx="6" />
            <path d="M12 22v1a12 12 0 0 0 24 0v-1M24 35v7" />
            {muted && <path className="slash" d="M8 6l32 36" />}
          </>
        )}
      </svg>
    </button>
  )
}
