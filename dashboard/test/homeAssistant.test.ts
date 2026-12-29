import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { HomeAssistant } from '../src/main/homeAssistant'
import type { HomeState, VoiceEvent } from '../src/shared/types'
import { startFakeHomeAssistant } from './fakeHomeAssistant'

let server: Awaited<ReturnType<typeof startFakeHomeAssistant>>
let home: HomeAssistant | undefined
let voice: VoiceEvent[]
const onHome = vi.fn<(state: HomeState) => void>()

const connect = (token = 'good-token') =>
  (home = new HomeAssistant(server.url, token, { onHome, onVoice: (event) => voice.push(event) }))
const connected = (client: HomeAssistant) =>
  vi.waitFor(() => {
    expect(client.state.status.state).toBe('connected')
    expect(client.state.lights.length).toBeGreaterThan(0)
  }, 5_000)
const types = () => voice.map((event) => event.type)

beforeEach(async () => {
  voice = []
  onHome.mockClear()
  server = await startFakeHomeAssistant()
})
afterEach(async () => {
  home?.stop()
  await server.close()
})

test('shows only lights, with their real state', async () => {
  const client = connect()
  await connected(client)
  expect(client.state.lights).toEqual([
    { id: 'light.garage', name: 'Garage', on: false, brightness: 0, dimmable: false, available: false },
    { id: 'light.kitchen', name: 'Kitchen', on: true, brightness: 80, dimmable: true, available: true },
    { id: 'light.porch', name: 'Porch', on: false, brightness: 0, dimmable: false, available: true },
    { id: 'light.lamp', name: 'Reading lamp', on: true, brightness: 50, dimmable: true, available: true, color: 'rgb(255 170 120)' }
  ])
})

test('dims and switches lights, and follows what happens', async () => {
  const client = connect()
  await connected(client)
  await client.setLight('light.kitchen', { on: true, brightness: 40 })
  await client.setLight('light.lamp', { on: false })
  expect(server.calls).toEqual([
    { service: 'turn_on', data: { brightness_pct: 40 }, target: { entity_id: 'light.kitchen' } },
    { service: 'turn_off', data: undefined, target: { entity_id: 'light.lamp' } }
  ])
  await vi.waitFor(() => {
    expect(client.state.lights.find((l) => l.id === 'light.kitchen')?.brightness).toBe(40)
    expect(client.state.lights.find((l) => l.id === 'light.lamp')?.on).toBe(false)
  })
})

test('refuses to control anything but a light', async () => {
  const client = connect()
  await connected(client)
  await expect(client.setLight('lock.front_door', { on: true })).rejects.toThrow('not a light')
  expect(server.calls).toEqual([])
})

test('stops after a refused token, so Home Assistant does not ban this computer', async () => {
  const client = connect('bad-token')
  await vi.waitFor(() => expect(client.state.status).toMatchObject({ state: 'error', message: expect.stringContaining('token') }))
  await new Promise((done) => setTimeout(done, 1_500))
  expect(server.logins).toBe(1)
})

test('comes back by itself after the connection drops', async () => {
  const client = connect()
  await connected(client)
  server.dropAll()
  await vi.waitFor(() => expect(onHome).toHaveBeenCalledWith(expect.objectContaining({ status: { state: 'connecting' } })))
  await connected(client)
  await client.setLight('light.porch', { on: true })
  expect(server.calls).toHaveLength(1)
}, 15_000)

test('carries a question through to a spoken answer', async () => {
  const client = connect()
  await connected(client)
  await client.startVoice('p2')
  // Sent before speech-to-text is ready, so these have to wait and still arrive.
  for (let i = 0; i < 4; i++) client.sendAudio(new Int16Array(1024).buffer)
  await vi.waitFor(() => expect(types()).toContain('ready'))
  client.sendAudio(new Int16Array(1024).buffer)
  client.finishSpeaking()
  await vi.waitFor(() => expect(types()).toContain('done'))
  expect(voice).toEqual([
    { type: 'ready' },
    { type: 'heard', text: 'How long do I boil an egg?' },
    { type: 'reply', text: 'Seven minutes for a jammy yolk, ten for firm.' },
    { type: 'speech', url: `${server.url}/api/tts_proxy/egg.wav` },
    { type: 'done' }
  ])
  expect(server.audioBytes).toBe(5 * 2048)
  expect(server.wrongHandler).toBe(0)
  expect(server.runs[0]).toMatchObject({ start_stage: 'stt', end_stage: 'tts', pipeline: 'p2', input: { sample_rate: 16000 } })

  // A follow-up belongs to the same conversation.
  await client.startVoice(null)
  await vi.waitFor(() => expect(server.runs[1]).toMatchObject({ conversation_id: 'conversation-1' }))
  expect(server.runs[1]).not.toHaveProperty('pipeline')
})

test('explains it when nothing was heard', async () => {
  const client = connect()
  await connected(client)
  server.mode = 'hears-nothing'
  await client.startVoice(null)
  client.finishSpeaking()
  await vi.waitFor(() => expect(types()).toContain('error'))
  expect(voice.at(-1)).toMatchObject({ message: expect.stringContaining("didn't catch that") })
  expect(types()).not.toContain('done')
})

test('says so when the connection drops mid-question', async () => {
  const client = connect()
  await connected(client)
  server.mode = 'hangs'
  await client.startVoice(null)
  await vi.waitFor(() => expect(types()).toContain('ready'))
  server.dropAll()
  await vi.waitFor(() => expect(voice.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('dropped') }))
  await connected(client)
  // The half-asked question isn't replayed.
  expect(server.runs).toHaveLength(1)
}, 15_000)

test('stays quiet after a question is canceled', async () => {
  const client = connect()
  await connected(client)
  await client.startVoice(null)
  await vi.waitFor(() => expect(types()).toContain('ready'))
  client.cancelVoice()
  client.sendAudio(new Int16Array(1024).buffer)
  await new Promise((done) => setTimeout(done, 200))
  expect(types()).toEqual(['ready'])
})
