import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { WebSocket } from 'ws'
import { RemoteServer, type RemoteHost, type StoredPhone } from '../src/main/remote'
import { forwardedUrl } from '../src/main/tailscale'
import type { DeviceState, RemoteState, SettingsPatch } from '../src/shared/types'

let saved: { enabled: boolean; phones: StoredPhone[] }
let state: DeviceState
let host: { [K in keyof RemoteHost]: RemoteHost[K] }
let server: RemoteServer
let seen: RemoteState | null

beforeEach(async () => {
  saved = { enabled: false, phones: [] }
  seen = null
  state = {
    device: { name: 'Kitchen', version: '1', api: 1 },
    settings: {
      name: 'Kitchen', brightness: 80, dimAtNight: false, volume: 50, place: null, units: 'fahrenheit',
      homeUrl: 'http://ha:8123', hasToken: true, pipeline: null, lights: null
    },
    home: { status: { state: 'demo' }, lights: [] },
    weather: { state: 'no-place' },
    system: {
      simulated: ['reboot'], micMuted: false, screenOn: true, bluetooth: false,
      wifi: null, temperature: null, battery: null, storage: null, updates: null
    },
    timers: []
  }
  host = {
    getState: () => state,
    saveSettings: vi.fn((patch: SettingsPatch) => {
      const { token: _token, ...rest } = patch
      state = { ...state, settings: { ...state.settings, ...rest } }
      server.publish()
    }),
    searchPlaces: async (query) => [{ name: query, latitude: 1, longitude: 2 }],
    getPipelines: async () => {
      throw new Error("Home Assistant isn't connected.")
    },
    getPicture: async () => Buffer.from([0xff, 0xd8, 0xff]),
    goHome: vi.fn(),
    restart: vi.fn(),
    changeSystem: vi.fn(async (patch) => void (state = { ...state, system: { ...state.system, ...patch } })),
    runSystem: vi.fn(),
    startTimer: vi.fn(),
    changeTimer: vi.fn((id: string) => id === 'pasta'),
    stopTimer: vi.fn((id: string) => id === 'pasta'),
    getRemoteSettings: () => saved,
    saveRemoteSettings: (patch) => void (saved = { ...saved, ...patch }),
    findAddress: async (port) => ({ url: `http://127.0.0.1:${port}`, tailscale: 'missing', command: '' }),
    onRemote: (next) => void (seen = next)
  }
  server = new RemoteServer(host, 0)
  await server.setEnabled(true)
})
afterEach(() => {
  vi.useRealTimers()
  server.stop()
})

const call = (method: string, path: string, { key, body, type = 'application/json' }: { key?: string; body?: unknown; type?: string } = {}) =>
  fetch(`http://127.0.0.1:${server.port}${path}`, {
    method,
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { 'content-type': type } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  })
const code = () => new URL(server.state.pairing!.link).searchParams.get('code')!
async function pair(name = "Chris's iPhone"): Promise<{ id: string; key: string; name: string }> {
  await server.startPairing()
  const response = await call('POST', '/v1/pair', { body: { code: code(), name } })
  expect(response.status).toBe(201)
  return (await response.json()) as { id: string; key: string; name: string }
}
function listen(key: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/v1/events`, { headers: { authorization: `Bearer ${key}` } })
  const messages: DeviceState[] = []
  socket.on('message', (data) => messages.push(JSON.parse(String(data))))
  const closed = new Promise<number>((resolve) => socket.on('close', resolve))
  socket.on('error', () => {})
  return { socket, messages, closed }
}

test('nothing answers without a key, whatever is asked', async () => {
  for (const [method, path] of [
    ['GET', '/v1/state'], ['PATCH', '/v1/settings'], ['GET', '/v1/places?q=boulder'], ['GET', '/v1/pipelines'],
    ['GET', '/v1/screen'], ['POST', '/v1/home'], ['POST', '/v1/restart'], ['PATCH', '/v1/system'],
    ['POST', '/v1/system/reboot'], ['POST', '/v1/system/shutdown'], ['POST', '/v1/system/updates'], ['DELETE', '/v1/pair'],
    ['POST', '/v1/timers'], ['PATCH', '/v1/timers/pasta'], ['DELETE', '/v1/timers/pasta'], ['GET', '/nope']
  ]) {
    expect((await call(method, path)).status, path).toBe(401)
    expect((await call(method, path, { key: 'x'.repeat(43) })).status, path).toBe(401)
  }
  expect(host.restart).not.toHaveBeenCalled()
  expect(host.runSystem).not.toHaveBeenCalled()
  const { closed, messages } = listen('x'.repeat(43))
  await closed
  expect(messages).toEqual([])
})

test('a code pairs one phone, once, and only its hash is kept', async () => {
  const phone = await pair()
  expect(phone.name).toBe('Kitchen')
  expect(server.state.pairing).toBeNull()
  expect(seen?.phones).toMatchObject([{ id: phone.id, name: "Chris's iPhone", connected: false }])
  expect(JSON.stringify(saved)).not.toContain(phone.key)
  expect(JSON.stringify(server.state)).not.toContain(saved.phones[0].keyHash)
  expect((await call('GET', '/v1/state', { key: phone.key })).status).toBe(200)
})

test('used, wrong and expired codes are refused', async () => {
  expect((await call('POST', '/v1/pair', { body: { code: 'anything', name: 'a' } })).status).toBe(403)
  await server.startPairing()
  const first = code()
  expect((await call('POST', '/v1/pair', { body: { code: 'wrong', name: 'a' } })).status).toBe(403)
  expect((await call('POST', '/v1/pair', { body: { code: first, name: 'a' } })).status).toBe(201)
  expect((await call('POST', '/v1/pair', { body: { code: first, name: 'b' } })).status).toBe(403)

  await server.startPairing()
  const second = code()
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 60_000 })
  expect((await call('POST', '/v1/pair', { body: { code: second, name: 'c' } })).status).toBe(403)
  expect(saved.phones).toHaveLength(1)
})

test('settings change, and every listening phone hears about it', async () => {
  const [a, b] = [await pair('A'), await pair('B')]
  const { messages } = listen(b.key)
  await vi.waitFor(() => expect(messages).toHaveLength(1))
  expect(server.state.phones.map((phone) => phone.connected)).toEqual([false, true])
  const response = await call('PATCH', '/v1/settings', { key: a.key, body: { brightness: 40, dimAtNight: true } })
  expect(((await response.json()) as DeviceState).settings).toMatchObject({ brightness: 40, dimAtNight: true })
  await vi.waitFor(() => expect(messages.at(-1)?.settings.brightness).toBe(40))
})

test('bad settings are refused whole', async () => {
  const { key } = await pair()
  for (const body of [
    { brightness: 5 }, { brightness: '50' }, { volume: 101 }, { name: '  ' }, { units: 'kelvin' }, { lights: ['switch.garage'] },
    { lights: 'all' }, { place: { name: 'x', latitude: 200, longitude: 0 } }, { place: { name: 'x', latitude: 1, longitude: 2, extra: 1 } },
    { remote: { enabled: true } }, { hasToken: false }, { constructor: 1 }, { brightness: 50, nonsense: 1 }, [], null, '{"__proto__":{"a":1}}', '{bad'
  ]) {
    expect((await call('PATCH', '/v1/settings', { key, body: body as never })).status, JSON.stringify(body)).toBe(400)
  }
  expect((await call('PATCH', '/v1/settings', { key, body: '{}', type: 'text/plain' })).status).toBe(415)
  expect(host.saveSettings).not.toHaveBeenCalled()
})

test("the saved token can't be sent to a new address", async () => {
  const { key } = await pair()
  const move = await call('PATCH', '/v1/settings', { key, body: { homeUrl: 'http://elsewhere' } })
  expect(move.status).toBe(400)
  expect((await call('PATCH', '/v1/settings', { key, body: { homeUrl: 'http://elsewhere', token: '' } })).status).toBe(400)
  expect(host.saveSettings).not.toHaveBeenCalled()
  const both = await call('PATCH', '/v1/settings', { key, body: { homeUrl: 'http://elsewhere', token: 'brand-new-token' } })
  expect(both.status).toBe(200)
  expect(await both.text()).not.toContain('brand-new-token')
})

test('too much at once is refused, and the server carries on', async () => {
  const { key } = await pair()
  const status = await call('PATCH', '/v1/settings', { key, body: `{"name":"${'a'.repeat(200_000)}"}` }).then((r) => r.status, () => 'dropped')
  expect([413, 'dropped']).toContain(status)
  expect((await call('GET', '/v1/state', { key })).status).toBe(200)
})

test('a removed phone is cut off at once', async () => {
  const [a, b] = [await pair('A'), await pair('B')]
  const { closed, messages } = listen(a.key)
  await vi.waitFor(() => expect(messages).toHaveLength(1))
  server.removePhone(a.id)
  expect(await closed).toBe(4001)
  expect((await call('GET', '/v1/state', { key: a.key })).status).toBe(401)
  expect((await call('DELETE', '/v1/pair', { key: b.key })).status).toBe(204)
  expect(saved.phones).toEqual([])
})

test('the screen, places, home and restart', async () => {
  const { key } = await pair()
  const picture = await call('GET', '/v1/screen', { key })
  expect(picture.headers.get('content-type')).toBe('image/jpeg')
  await server.startPairing()
  expect((await call('GET', '/v1/screen', { key })).status).toBe(503)
  expect(await (await call('GET', '/v1/places?q=boulder', { key })).json()).toEqual([{ name: 'boulder', latitude: 1, longitude: 2 }])
  expect((await call('GET', '/v1/places?q=b', { key })).status).toBe(400)
  const pipelines = await call('GET', '/v1/pipelines', { key })
  expect([pipelines.status, await pipelines.json()]).toEqual([502, { error: "Home Assistant isn't connected." }])
  expect((await call('POST', '/v1/home', { key })).status).toBe(204)
  expect(host.goHome).toHaveBeenCalledOnce()
  expect((await call('POST', '/v1/restart', { key })).status).toBe(202)
  await vi.waitFor(() => expect(host.restart).toHaveBeenCalledOnce())
})

test('system controls take only what is on the list, and say when they pretend', async () => {
  const { key } = await pair()
  const muted = await call('PATCH', '/v1/system', { key, body: { micMuted: true } })
  expect(((await muted.json()) as DeviceState).system.micMuted).toBe(true)
  for (const body of [{ micMuted: 'yes' }, { temperature: 10 }, { simulated: [] }, { reboot: true }, { command: 'ls' }, []]) {
    expect((await call('PATCH', '/v1/system', { key, body })).status, JSON.stringify(body)).toBe(400)
  }
  expect(host.changeSystem).toHaveBeenCalledOnce()

  const reboot = await call('POST', '/v1/system/reboot', { key })
  expect([reboot.status, await reboot.json()]).toEqual([202, { simulated: true }])
  await vi.waitFor(() => expect(host.runSystem).toHaveBeenCalledWith('reboot'))
  expect(await (await call('POST', '/v1/system/shutdown', { key })).json()).toEqual({ simulated: false })
  await vi.waitFor(() => expect(host.runSystem).toHaveBeenCalledWith('shutDown'))
  expect((await call('POST', '/v1/system/format', { key })).status).toBe(404)
})

test('timers can be started, changed and stopped, within reason', async () => {
  const { key } = await pair()
  const started = await call('POST', '/v1/timers', { key, body: { seconds: 540, label: 'pasta' } })
  expect(started.status).toBe(201)
  expect(await started.json()).toEqual(state)
  expect((await call('POST', '/v1/timers', { key, body: { seconds: 60 } })).status).toBe(201)
  expect(vi.mocked(host.startTimer).mock.calls).toEqual([[540, 'pasta'], [60, null]])
  for (const body of [{}, { seconds: 0 }, { seconds: 1.5 }, { seconds: 86_401 }, { seconds: '60' }, { seconds: 60, label: 'x'.repeat(41) }, { seconds: 60, ring: true }, []]) {
    expect((await call('POST', '/v1/timers', { key, body })).status, JSON.stringify(body)).toBe(400)
  }
  expect(host.startTimer).toHaveBeenCalledTimes(2)

  expect((await call('PATCH', '/v1/timers/pasta', { key, body: { add: 60 } })).status).toBe(200)
  expect((await call('PATCH', '/v1/timers/pasta', { key, body: { add: -60 } })).status).toBe(400)
  expect((await call('PATCH', '/v1/timers/eggs', { key, body: { paused: true } })).status).toBe(404)
  expect((await call('DELETE', '/v1/timers/pasta', { key })).status).toBe(200)
  expect((await call('DELETE', '/v1/timers/eggs', { key })).status).toBe(404)
  expect(vi.mocked(host.changeTimer).mock.calls).toEqual([['pasta', { add: 60 }], ['eggs', { paused: true }]])

  vi.mocked(host.startTimer).mockImplementationOnce(() => {
    throw new Error("That's 12 timers already.")
  })
  const full = await call('POST', '/v1/timers', { key, body: { seconds: 60 } })
  expect([full.status, await full.json()]).toEqual([409, { error: "That's 12 timers already." }])
})

test('turning it off closes everything, and keeps the phones for later', async () => {
  const { key } = await pair()
  const { closed, messages } = listen(key)
  await vi.waitFor(() => expect(messages).toHaveLength(1))
  await server.setEnabled(false)
  await closed
  await expect(call('GET', '/v1/state', { key })).rejects.toThrow()
  await server.setEnabled(true)
  expect((await call('GET', '/v1/state', { key })).status).toBe(200)
})

test('says so when the port is taken', async () => {
  const other = new RemoteServer(host, server.port)
  await other.start()
  expect(other.state.problem).toContain('is using port')
})

test('finds the address Tailscale forwards', () => {
  const web = (proxy: string) => ({ 'mac.tail1.ts.net:443': { Handlers: { '/': { Proxy: proxy } } } })
  const TCP = { '443': { HTTPS: true } }
  expect(forwardedUrl({ TCP, Web: web('http://127.0.0.1:8770') }, 8770)).toBe('https://mac.tail1.ts.net')
  expect(forwardedUrl({ Foreground: { a: { TCP, Web: web('http://localhost:8770') } } }, 8770)).toBe('https://mac.tail1.ts.net')
  expect(forwardedUrl({ TCP, Web: web('http://127.0.0.1:3000') }, 8770)).toBeNull()
  expect(forwardedUrl({ TCP: { '8443': { HTTPS: true } }, Web: { 'mac.tail1.ts.net:8443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:8770' } } } } }, 8770)).toBe('https://mac.tail1.ts.net:8443')
  expect(forwardedUrl({}, 8770)).toBeNull()
})
