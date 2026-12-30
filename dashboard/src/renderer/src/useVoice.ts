import type { VoiceEvent } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { plainError } from './hooks'

export type Voice =
  | { phase: 'idle' }
  | { phase: 'starting' | 'listening' | 'typing' }
  | { phase: 'thinking'; heard: string }
  | { phase: 'answering'; heard: string; reply: string }
  | { phase: 'error'; message: string }

const MAX_LISTENING_MS = 20_000

interface Mic {
  close(): void
}

async function openMic(onLevel: (level: number) => void): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
  })
  // Asking for this rate makes Chromium do the resampling.
  const context = new AudioContext({ sampleRate: 16_000 })
  const close = () => {
    stream.getTracks().forEach((track) => track.stop())
    void context.close().catch(() => {})
  }
  try {
    await context.audioWorklet.addModule(new URL('mic-worklet.js', document.baseURI).href)
    const node = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0 })
    node.port.onmessage = ({ data }: MessageEvent<{ audio: ArrayBuffer; level: number }>) => {
      window.dashboard.sendAudio(data.audio)
      onLevel(data.level)
    }
    context.createMediaStreamSource(stream).connect(node)
  } catch (error) {
    close()
    throw error
  }
  return { close }
}

/** One conversation at a time: listen, think, answer, then get out of the way. */
export function useVoice(volume: number) {
  const [voice, setVoice] = useState<Voice>({ phase: 'idle' })
  /** 0 to 1. Read on each frame, so it isn't state. */
  const level = useRef(0)
  const mic = useRef<Mic | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const timer = useRef(0)
  /** 0 to 100, as set for spoken answers. */
  const loudness = useRef(volume)
  /** Counts conversations, so late results of an old one are ignored. */
  const run = useRef(0)

  useEffect(() => {
    loudness.current = volume
    if (audio.current) audio.current.volume = volume / 100
  }, [volume])

  const quiet = useCallback(() => {
    clearTimeout(timer.current)
    mic.current?.close()
    mic.current = null
    level.current = 0
  }, [])

  const silence = useCallback(() => {
    if (audio.current) {
      audio.current.onended = audio.current.onerror = null
      audio.current.pause()
      audio.current = null
    }
  }, [])

  const dismiss = useCallback(() => {
    run.current++
    quiet()
    silence()
    window.dashboard.cancelVoice()
    setVoice({ phase: 'idle' })
  }, [])

  const leaveAfter = useCallback((ms: number) => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(dismiss, ms)
  }, [])

  const fail = useCallback((message: string) => {
    quiet()
    silence()
    setVoice({ phase: 'error', message })
    leaveAfter(9_000)
  }, [])

  const finish = useCallback(() => {
    quiet()
    setVoice({ phase: 'thinking', heard: '' })
    window.dashboard.finishSpeaking()
  }, [])

  const start = useCallback(async () => {
    const mine = ++run.current
    quiet()
    silence()
    setVoice({ phase: 'starting' })
    try {
      await window.dashboard.startVoice()
      if (mine !== run.current) return
      const opened = await openMic((next) => {
        // Speech is quiet as a number, so lift it, then let it fall slowly.
        level.current = Math.max(Math.min(1, next * 7), level.current * 0.8)
      })
      if (mine !== run.current) return opened.close()
      mic.current = opened
      setVoice((now) => (now.phase === 'starting' ? { phase: 'listening' } : now))
      timer.current = window.setTimeout(finish, MAX_LISTENING_MS)
    } catch (error) {
      if (mine !== run.current) return
      window.dashboard.cancelVoice()
      fail(
        error instanceof DOMException
          ? error.name === 'NotFoundError'
            ? 'No microphone found. Plug one in and try again.'
            : "Can't use the microphone. Check that this app is allowed to."
          : plainError(error)
      )
    }
  }, [])

  /** For when talking won't do. */
  const type = useCallback(() => {
    dismiss()
    setVoice({ phase: 'typing' })
  }, [])

  const ask = useCallback((text: string) => {
    setVoice({ phase: 'thinking', heard: text })
    window.dashboard.askText(text)
  }, [])

  useEffect(() => {
    const stop = window.dashboard.onVoice((event: VoiceEvent) => {
      switch (event.type) {
        case 'heard':
          quiet()
          setVoice({ phase: 'thinking', heard: event.text })
          break
        case 'handled':
          // It can be seen or heard already, so don't stay in the way.
          if (event.text === null) return dismiss()
          setVoice({ phase: 'answering', heard: '', reply: event.text })
          leaveAfter(1_800)
          break
        case 'reply':
          setVoice((now) => ({ phase: 'answering', heard: 'heard' in now ? now.heard : '', reply: event.text }))
          break
        case 'speech': {
          silence()
          const player = new Audio(event.url)
          player.volume = loudness.current / 100
          audio.current = player
          const over = () => {
            if (audio.current !== player) return
            audio.current = null
            leaveAfter(4_000)
          }
          player.onended = over
          // The words are on screen, so a failed voice isn't worth an error.
          player.onerror = over
          void player.play().catch(over)
          break
        }
        case 'done':
          quiet()
          if (!audio.current) leaveAfter(7_000)
          break
        case 'error':
          fail(event.message)
          break
      }
    })
    return () => {
      stop()
      quiet()
      silence()
    }
  }, [])

  return { voice, level, start, finish, dismiss, type, ask }
}
