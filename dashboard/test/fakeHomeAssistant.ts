import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocketServer, type WebSocket } from 'ws'

type Mode = 'answers' | 'hears-nothing' | 'hangs' | 'has-no-voice'

/** Just enough of Home Assistant to test against: auth, lights and one voice pipeline. */
export async function startFakeHomeAssistant({ token = 'good-token', port = 0 } = {}) {
  const lights: Record<string, { s: string; a: Record<string, unknown> }> = {
    'light.kitchen': { s: 'on', a: { friendly_name: 'Kitchen', brightness: 204, supported_color_modes: ['brightness'] } },
    'light.lamp': { s: 'on', a: { friendly_name: 'Reading lamp', brightness: 128, rgb_color: [255, 170, 120], supported_color_modes: ['color_temp', 'rgb'] } },
    'light.porch': { s: 'off', a: { friendly_name: 'Porch', supported_color_modes: ['onoff'] } },
    'light.garage': { s: 'unavailable', a: { friendly_name: 'Garage' } },
    'switch.fan': { s: 'on', a: { friendly_name: 'Fan' } }
  }
  const server = {
    lights,
    calls: [] as { service: string; data?: Record<string, unknown>; target?: Record<string, unknown> }[],
    runs: [] as Record<string, unknown>[],
    audioBytes: 0,
    wrongHandler: 0,
    logins: 0,
    mode: 'answers' as Mode,
    /** What the pretend speech-to-text hears. */
    says: ' How long do I boil an egg?',
    /** How much audio makes the pretend speech-to-text decide that the person is done. */
    enough: 64_000,
    url: '',
    dropAll: () => sockets.clients.forEach((socket) => socket.terminate()),
    close: () => {
      sockets.clients.forEach((socket) => socket.terminate())
      return new Promise<void>((done) => http.close(() => done()))
    }
  }

  const http = createServer((_request, response) => {
    // Half a second of silence, as a WAV file.
    const audio = Buffer.alloc(44 + 16_000)
    audio.write('RIFF', 0)
    audio.writeUInt32LE(36 + 16_000, 4)
    audio.write('WAVEfmt ', 8)
    audio.writeUInt32LE(16, 16)
    audio.writeUInt16LE(1, 20)
    audio.writeUInt16LE(1, 22)
    audio.writeUInt32LE(16_000, 24)
    audio.writeUInt32LE(32_000, 28)
    audio.writeUInt16LE(2, 32)
    audio.writeUInt16LE(16, 34)
    audio.write('data', 36)
    audio.writeUInt32LE(16_000, 40)
    response.writeHead(200, { 'content-type': 'audio/wav' }).end(audio)
  })
  const sockets = new WebSocketServer({ server: http, path: '/api/websocket' })

  sockets.on('connection', (socket: WebSocket) => {
    let entitySubscription = 0
    let run: { id: number; heard: number; over: boolean } | null = null
    const send = (message: unknown) => socket.send(JSON.stringify(message))
    const event = (id: number, type: string, data: unknown = null) => send({ id, type: 'event', event: { type, data } })

    const answer = async () => {
      if (!run || run.over || server.mode === 'hangs') return
      run.over = true
      const { id } = run
      if (server.mode === 'hears-nothing') {
        event(id, 'error', { code: 'stt-no-text-recognized', message: 'No text recognized' })
        return event(id, 'run-end')
      }
      event(id, 'stt-end', { stt_output: { text: server.says } })
      event(id, 'run-end')
    }

    const reply = async (id: number, start: string) => {
      const pause = () => new Promise((done) => setTimeout(done, 40))
      await pause()
      if (start === 'intent') {
        event(id, 'intent-end', {
          intent_output: {
            conversation_id: 'conversation-1',
            response: { speech: { plain: { speech: 'Seven minutes for a jammy yolk, ten for firm.' } } }
          }
        })
        await pause()
      }
      if (server.mode === 'has-no-voice') event(id, 'error', { code: 'tts-failed', message: 'Unexpected error' })
      else event(id, 'tts-end', { tts_output: { url: `/api/tts_proxy/${start}.wav`, mime_type: 'audio/wav' } })
      event(id, 'run-end')
    }

    send({ type: 'auth_required', ha_version: '2026.12.3' })
    socket.on('message', (raw: Buffer, isBinary) => {
      if (isBinary) {
        if (!run || raw[0] !== 7) return void server.wrongHandler++
        server.audioBytes += raw.length - 1
        run.heard += raw.length - 1
        if (raw.length === 1 || run.heard >= server.enough) void answer()
        return
      }
      const message = JSON.parse(raw.toString())
      if (message.type === 'auth') {
        server.logins++
        const ok = message.access_token === token
        send(ok ? { type: 'auth_ok', ha_version: '2026.12.3' } : { type: 'auth_invalid', message: 'Invalid access token' })
        if (!ok) socket.close()
        return
      }
      const { id } = message
      const result = (value: unknown = null) => send({ id, type: 'result', success: true, result: value })
      switch (message.type) {
        case 'subscribe_entities':
          entitySubscription = id
          result()
          send({ id, type: 'event', event: { a: Object.fromEntries(Object.entries(lights).map(([key, l]) => [key, { ...l, c: 'x', lc: 0 }])) } })
          break
        case 'call_service': {
          server.calls.push({ service: message.service, data: message.service_data, target: message.target })
          const light = lights[message.target.entity_id]
          light.s = message.service === 'turn_on' ? 'on' : 'off'
          if (light.s === 'on' && message.service_data?.brightness_pct) {
            light.a.brightness = Math.round(message.service_data.brightness_pct * 2.55)
          }
          result({ context: {} })
          send({ id: entitySubscription, type: 'event', event: { c: { [message.target.entity_id]: { '+': { s: light.s, a: light.a, lc: 1 } } } } })
          break
        }
        case 'assist_pipeline/pipeline/list':
          result({ pipelines: [{ id: 'p1', name: 'Home Assistant' }, { id: 'p2', name: 'Hermes' }], preferred_pipeline: 'p1' })
          break
        case 'assist_pipeline/run':
          server.runs.push(message)
          result()
          if (message.start_stage !== 'stt') {
            event(id, 'run-start', { pipeline: message.pipeline ?? 'p1', runner_data: { stt_binary_handler_id: null, timeout: 300 } })
            if (server.mode !== 'hangs') void reply(id, message.start_stage)
            break
          }
          run = { id, heard: 0, over: false }
          event(id, 'run-start', { pipeline: message.pipeline ?? 'p1', runner_data: { stt_binary_handler_id: 7, timeout: 300 } })
          setTimeout(() => event(id, 'stt-start', { engine: 'stt.fake' }), 60)
          break
        default:
          result()
      }
    })
  })

  await new Promise<void>((done) => http.listen(port, '127.0.0.1', done))
  server.url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  return server
}
