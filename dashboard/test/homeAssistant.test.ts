import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Conversation } from '../src/main/conversation'
import type { Reply } from '../src/main/display'
import { HomeAssistant } from '../src/main/homeAssistant'
import type { HomeState, VoiceEvent } from '../src/shared/types'
import { startFakeHomeAssistant } from './fakeHomeAssistant'

let server: Awaited<ReturnType<typeof startFakeHomeAssistant>>
let home: HomeAssistant | undefined
let voice: VoiceEvent[]
const command = vi.fn<(text: string) => Promise<Reply | null>>()
const onHome = vi.fn<(state: HomeState) => void>()

const connect = (token = 'good-token') =>
  (home = new HomeAssistant(server.url, token, { onHome }))
const connected = (client: HomeAssistant) =>
  vi.waitFor(() => {
    expect(client.state.status.state).toBe('connected')
    expect(client.state.lights.length).toBeGreaterThan(0)
  }, 5_000)
const talk = (client: HomeAssistant, pipeline: string | null = null) =>
  new Conversation({ home: () => client, pipeline: () => pipeline, command, emit: (event) => voice.push(event) })
const types = () => voice.map((event) => event.type)

beforeEach(async () => {
  voice = []
  onHome.mockClear()
  command.mockReset().mockResolvedValue(null)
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

test('hears a question, then has the house answer it', async () => {
  const client = connect()
  await connected(client)
  const conversation = talk(client, 'p2')
  conversation.start()
  // Sent before speech-to-text is ready, so these have to wait and still arrive.
  for (let i = 0; i < 4; i++) conversation.send(new Int16Array(1024).buffer)
  await vi.waitFor(() => expect(types()).toContain('ready'))
  conversation.send(new Int16Array(1024).buffer)
  conversation.finish()
  await vi.waitFor(() => expect(types()).toContain('done'))
  expect(voice).toEqual([
    { type: 'ready' },
    { type: 'heard', text: 'How long do I boil an egg?' },
    { type: 'reply', text: 'Seven minutes for a jammy yolk, ten for firm.' },
    { type: 'speech', url: `${server.url}/api/tts_proxy/intent.wav` },
    { type: 'done' }
  ])
  expect(command).toHaveBeenCalledExactlyOnceWith('How long do I boil an egg?')
  expect(server.audioBytes).toBe(5 * 2048)
  expect(server.wrongHandler).toBe(0)
  expect(server.runs).toMatchObject([
    { start_stage: 'stt', end_stage: 'stt', pipeline: 'p2', input: { sample_rate: 16000 } },
    { start_stage: 'intent', end_stage: 'tts', pipeline: 'p2', input: { text: 'How long do I boil an egg?' } }
  ])
  expect(server.runs[1]).not.toHaveProperty('conversation_id')

  // A follow-up belongs to the same conversation.
  talk(client).ask('And a duck egg?')
  await vi.waitFor(() => expect(server.runs[2]).toMatchObject({ conversation_id: 'conversation-1', input: { text: 'And a duck egg?' } }))
  expect(server.runs[2]).not.toHaveProperty('pipeline')
})

test("the house never hears about the display's own commands", async () => {
  const client = connect()
  await connected(client)
  const conversation = talk(client, 'p2')
  server.says = 'Turn it down.'
  command.mockResolvedValueOnce({ text: 'Volume 40%', speak: false })
  conversation.start()
  await vi.waitFor(() => expect(types()).toContain('ready'))
  conversation.finish()
  await vi.waitFor(() => expect(types()).toContain('handled'))
  expect(voice.slice(1)).toEqual([{ type: 'heard', text: 'Turn it down.' }, { type: 'handled', text: 'Volume 40%' }])

  voice = []
  command.mockResolvedValueOnce({ text: '10 minutes, starting now.', speak: true })
  conversation.ask('Set a timer for ten minutes')
  await vi.waitFor(() => expect(types()).toContain('done'))
  expect(voice.slice(1)).toEqual([
    { type: 'reply', text: '10 minutes, starting now.' },
    { type: 'speech', url: `${server.url}/api/tts_proxy/tts.wav` },
    { type: 'done' }
  ])
  expect(server.runs.map((run) => run.start_stage)).toEqual(['stt', 'tts'])
  expect(server.runs[1]).toMatchObject({ end_stage: 'tts', input: { text: '10 minutes, starting now.' }, pipeline: 'p2' })
})

test('a broken voice still leaves the words', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  const client = connect()
  await connected(client)
  server.mode = 'has-no-voice'
  talk(client).ask('How long do I boil an egg?')
  await vi.waitFor(() => expect(types()).toEqual(['heard', 'reply', 'done']))
  voice = []
  command.mockResolvedValueOnce({ text: 'Done.', speak: true })
  talk(client).ask('Set a timer')
  await vi.waitFor(() => expect(types()).toEqual(['heard', 'reply', 'done']))
  quiet.mockRestore()
})

test('commands work without Home Assistant, and questions say what is missing', async () => {
  const client = connect('bad-token')
  await vi.waitFor(() => expect(client.state.status.state).toBe('error'))
  command.mockResolvedValueOnce({ text: '5 minutes, starting now.', speak: true })
  talk(client).ask('Five minute timer')
  await vi.waitFor(() => expect(types()).toEqual(['heard', 'reply', 'done']))
  voice = []
  talk(client).ask('Why is the sky blue?')
  await vi.waitFor(() => expect(voice.at(-1)).toEqual({ type: 'error', message: "Home Assistant isn't connected." }))
})

test('explains it when nothing was heard', async () => {
  const client = connect()
  await connected(client)
  server.mode = 'hears-nothing'
  const conversation = talk(client)
  conversation.start()
  conversation.finish()
  await vi.waitFor(() => expect(types()).toContain('error'))
  expect(voice.at(-1)).toMatchObject({ message: expect.stringContaining("didn't catch that") })
  expect(types()).not.toContain('done')
  expect(command).not.toHaveBeenCalled()
})

test('says so when the connection drops, while listening or while answering', async () => {
  const client = connect()
  await connected(client)
  server.mode = 'hangs'
  const conversation = talk(client)
  conversation.start()
  await vi.waitFor(() => expect(types()).toContain('ready'))
  server.dropAll()
  await vi.waitFor(() => expect(voice.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('dropped') }))
  await connected(client)
  // The half-asked question isn't replayed.
  expect(server.runs).toHaveLength(1)

  voice = []
  conversation.ask('How long do I boil an egg?')
  await vi.waitFor(() => expect(server.runs).toHaveLength(2))
  server.dropAll()
  await vi.waitFor(() => expect(voice.at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('dropped') }))
}, 15_000)

test('stays quiet after a question is canceled', async () => {
  const client = connect()
  await connected(client)
  const conversation = talk(client)
  conversation.start()
  await vi.waitFor(() => expect(types()).toContain('ready'))
  conversation.cancel()
  conversation.send(new Int16Array(1024).buffer)
  conversation.ask('How long do I boil an egg?')
  await vi.waitFor(() => expect(server.runs).toHaveLength(2), { interval: 2 })
  conversation.cancel()
  await new Promise((done) => setTimeout(done, 200))
  expect(types()).toEqual(['ready', 'heard'])
})
