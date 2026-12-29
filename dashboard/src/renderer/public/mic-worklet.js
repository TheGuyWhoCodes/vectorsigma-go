/** Turns microphone audio into the 16-bit chunks that Home Assistant expects. */
class Mic extends AudioWorkletProcessor {
  chunk = new Int16Array(1024)
  filled = 0
  energy = 0

  process([input]) {
    const samples = input[0]
    if (!samples) return true
    for (const sample of samples) {
      const clipped = Math.max(-1, Math.min(1, sample))
      this.energy += clipped * clipped
      this.chunk[this.filled++] = clipped * 32767
      if (this.filled === this.chunk.length) {
        const level = Math.sqrt(this.energy / this.filled)
        this.port.postMessage({ audio: this.chunk.buffer, level }, [this.chunk.buffer])
        this.chunk = new Int16Array(1024)
        this.filled = 0
        this.energy = 0
      }
    }
    return true
  }
}
registerProcessor('mic', Mic)
