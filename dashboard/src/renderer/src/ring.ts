import { useEffect, useRef } from 'react'

/** A timer that can't be heard is no use, so it never rings quieter than this. */
const QUIETEST = 30
const EVERY_SECONDS = 1.9
/** When each strike lands, in seconds, and its pitch. */
const STRIKES = [
  [0, 1046.5],
  [0.16, 1318.5],
  [0.32, 1568]
] as const

/** Struck glass: a clear note, with two fainter ones above it that die away sooner. */
function strike(context: AudioContext, output: AudioNode, at: number, pitch: number): void {
  for (const [times, loud, lasts] of [
    [1, 0.42, 1.3],
    [2.76, 0.12, 0.5],
    [5.4, 0.05, 0.22]
  ]) {
    const tone = context.createOscillator()
    const envelope = context.createGain()
    tone.frequency.value = pitch * times
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(loud, at + 0.006)
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + lasts)
    tone.connect(envelope).connect(output)
    tone.start(at)
    tone.stop(at + lasts)
  }
}

/** Rings while it's told to. Made here from scratch, so it needs no files, network or Home Assistant. */
export function useRing(ringing: boolean, volume: number | null): void {
  const output = useRef<GainNode | null>(null)
  const loudness = volume === null ? 1 : Math.max(QUIETEST, volume) / 100

  useEffect(() => {
    if (output.current) output.current.gain.value = loudness
  }, [loudness])

  useEffect(() => {
    if (!ringing) return
    const context = new AudioContext()
    const gain = context.createGain()
    gain.gain.value = loudness
    gain.connect(context.destination)
    output.current = gain
    const play = () => STRIKES.forEach(([after, pitch]) => strike(context, gain, context.currentTime + 0.03 + after, pitch))
    play()
    const timer = setInterval(play, EVERY_SECONDS * 1000)
    return () => {
      clearInterval(timer)
      output.current = null
      void context.close()
    }
  }, [ringing])
}
