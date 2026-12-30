import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import type { DeviceState, Pipeline, Place, RemoteAddress, RemoteState, SettingsPatch, SystemPatch, TimerPatch } from '../shared/types'
import { BadRequest, readNewTimer, readPatch, readSystemPatch, readTimerPatch } from './patch'
import type { SystemAction } from './system'

export const REMOTE_PORT = 8770

const ACTIONS: Record<string, SystemAction> = {
  'POST /v1/system/reboot': 'reboot',
  'POST /v1/system/shutdown': 'shutDown',
  'POST /v1/system/updates': 'installUpdates'
}

const PAIRING_MS = 5 * 60_000
const MAX_BODY = 32 * 1024
const MAX_PHONES = 20

export interface StoredPhone {
  id: string
  name: string
  /** SHA-256 of its key. The key itself exists only on the phone. */
  keyHash: string
  pairedAt: number
}

/** What the server needs from the rest of the app. */
export interface RemoteHost {
  getState(): DeviceState
  saveSettings(patch: SettingsPatch): void
  searchPlaces(query: string): Promise<Place[]>
  getPipelines(): Promise<Pipeline[]>
  /** A JPEG of the screen, or null when there is nothing to see. */
  getPicture(): Promise<Buffer | null>
  goHome(): void
  restart(): void
  changeSystem(patch: SystemPatch): Promise<void>
  runSystem(action: SystemAction): void
  startTimer(seconds: number, label: string | null): void
  /** False when there's no such timer. */
  changeTimer(id: string, patch: TimerPatch): boolean
  stopTimer(id: string): boolean

  getRemoteSettings(): { enabled: boolean; phones: StoredPhone[] }
  saveRemoteSettings(patch: { enabled?: boolean; phones?: StoredPhone[] }): void
  findAddress(port: number): Promise<RemoteAddress>
  onRemote(state: RemoteState): void
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex')
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/**
 * Lets paired phones see and control this display.
 *
 * It listens on this computer only. Tailscale forwards to it, and adds HTTPS.
 */
export class RemoteServer {
  private server: Server | null = null
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  private readonly connected = new Map<WebSocket, { id: string; alive: boolean }>()
  private heartbeat: NodeJS.Timeout | undefined
  private publishing: NodeJS.Timeout | undefined
  private lastSent = ''
  private pairing: { codeHash: string; link: string; expiresAt: number; timer: NodeJS.Timeout } | null = null
  private address: RemoteAddress | null = null
  private problem: string | null = null
  port = 0

  constructor(
    private readonly host: RemoteHost,
    private readonly wantedPort = REMOTE_PORT
  ) {}

  get state(): RemoteState {
    const { enabled, phones } = this.host.getRemoteSettings()
    const online = new Set([...this.connected.values()].map(({ id }) => id))
    return {
      enabled,
      problem: this.problem,
      address: this.address,
      pairing: this.pairing && { link: this.pairing.link, expiresAt: this.pairing.expiresAt },
      phones: phones.map(({ id, name, pairedAt }) => ({ id, name, pairedAt, connected: online.has(id) }))
    }
  }

  async setEnabled(enabled: boolean): Promise<void> {
    this.host.saveRemoteSettings({ enabled })
    if (enabled) await this.start()
    else this.stop()
    this.changed()
  }

  async start(): Promise<void> {
    if (this.server) return
    this.problem = null
    const server = createServer((request, response) => void this.answer(request, response))
    server.on('upgrade', (request, socket, head) => this.upgrade(request, socket, head))
    server.headersTimeout = server.requestTimeout = 15_000
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(this.wantedPort, '127.0.0.1', resolve)
      })
    } catch (error) {
      this.problem =
        (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
          ? `Something else on this computer is using port ${this.wantedPort}.`
          : 'The connection for phones could not start.'
      return this.changed()
    }
    server.on('error', () => {})
    this.server = server
    this.port = (server.address() as AddressInfo).port
    this.heartbeat = setInterval(() => this.checkPulse(), 30_000)
    await this.checkAddress()
  }

  stop(): void {
    this.stopPairing()
    clearInterval(this.heartbeat)
    clearTimeout(this.publishing)
    this.publishing = undefined
    for (const socket of this.connected.keys()) socket.close(1001)
    this.server?.close()
    this.server?.closeIdleConnections()
    this.server = null
    this.address = null
    this.problem = null
  }

  async checkAddress(): Promise<void> {
    if (!this.server) return
    const address = await this.host.findAddress(this.port)
    if (!this.server) return
    this.address = address
    this.changed()
  }

  /** Opens an invitation that works once. */
  async startPairing(): Promise<void> {
    if (!this.server) throw new Error('Turn on phone control first.')
    if (this.host.getRemoteSettings().phones.length >= MAX_PHONES) throw new Error('Remove a phone before pairing another.')
    await this.checkAddress()
    if (!this.address) return
    this.stopPairing()
    const code = randomBytes(16).toString('base64url')
    this.pairing = {
      codeHash: hash(code),
      link: `vectorsigma://pair?${new URLSearchParams({ url: this.address.url, code })}`,
      expiresAt: Date.now() + PAIRING_MS,
      timer: setTimeout(() => this.stopPairing(), PAIRING_MS)
    }
    this.changed()
  }

  stopPairing(): void {
    if (!this.pairing) return
    clearTimeout(this.pairing.timer)
    this.pairing = null
    this.changed()
  }

  removePhone(id: string): void {
    this.host.saveRemoteSettings({ phones: this.host.getRemoteSettings().phones.filter((phone) => phone.id !== id) })
    for (const [socket, phone] of this.connected) if (phone.id === id) socket.close(4001, 'Unpaired')
    this.changed()
  }

  /** Tells connected phones what changed. Bursts, such as a light being dimmed, go out together. */
  publish(): void {
    if (!this.connected.size || this.publishing) return
    this.publishing = setTimeout(() => {
      this.publishing = undefined
      const message = JSON.stringify(this.host.getState())
      if (message === this.lastSent) return
      this.lastSent = message
      for (const socket of this.connected.keys()) if (socket.readyState === WebSocket.OPEN) socket.send(message)
    }, 80)
  }

  private changed(): void {
    this.host.onRemote(this.state)
  }

  private phoneFor(request: IncomingMessage): StoredPhone | null {
    const key = /^Bearer (\S{20,200})$/.exec(request.headers.authorization ?? '')?.[1]
    if (!key) return null
    const keyHash = hash(key)
    return this.host.getRemoteSettings().phones.find((phone) => same(phone.keyHash, keyHash)) ?? null
  }

  private async answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const reply = (status: number, body: unknown, type = 'application/json') => {
      const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body === undefined ? '' : JSON.stringify(body))
      response.writeHead(status, {
        ...(bytes.length ? { 'content-type': type } : {}),
        'content-length': bytes.length,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...(status === 401 ? { 'www-authenticate': 'Bearer' } : {})
      })
      response.end(bytes)
    }
    try {
      const url = new URL(request.url ?? '/', 'http://localhost')
      const route = `${request.method} ${url.pathname}`
      if (route === 'POST /v1/pair') return reply(201, this.pair(await readJson(request)))

      const phone = this.phoneFor(request)
      if (!phone) throw new HttpError(401, "This phone isn't paired with the display.")

      const action = ACTIONS[route]
      if (action) {
        // Answer first. The device may be gone a moment later.
        response.once('finish', () => setTimeout(() => this.host.runSystem(action), 150))
        return reply(202, { simulated: this.host.getState().system.simulated.includes(action) })
      }

      const timer = /^\/v1\/timers\/([\w-]{1,60})$/.exec(url.pathname)?.[1]
      if (timer && (request.method === 'PATCH' || request.method === 'DELETE')) {
        const patch = request.method === 'PATCH' ? readTimerPatch(await readJson(request)) : null
        const found = await refusing(() => (patch ? this.host.changeTimer(timer, patch) : this.host.stopTimer(timer)))
        if (!found) throw new HttpError(404, 'That timer is gone.')
        return reply(200, this.host.getState())
      }

      switch (route) {
        case 'POST /v1/timers': {
          const { seconds, label } = readNewTimer(await readJson(request))
          await refusing(() => this.host.startTimer(seconds, label ?? null))
          return reply(201, this.host.getState())
        }
        case 'GET /v1/state':
          return reply(200, this.host.getState())
        case 'PATCH /v1/settings':
          this.host.saveSettings(readPatch(await readJson(request)))
          return reply(200, this.host.getState())
        case 'PATCH /v1/system': {
          const patch = readSystemPatch(await readJson(request))
          await trying(() => this.host.changeSystem(patch))
          return reply(200, this.host.getState())
        }
        case 'GET /v1/places': {
          const query = (url.searchParams.get('q') ?? '').trim()
          if (query.length < 2 || query.length > 100) throw new BadRequest('Search for at least two letters.')
          return reply(200, await trying(() => this.host.searchPlaces(query)))
        }
        case 'GET /v1/pipelines':
          return reply(200, await trying(() => this.host.getPipelines()))
        case 'GET /v1/screen': {
          // An open invitation is for whoever is standing in front of it.
          const picture = this.pairing ? null : await this.host.getPicture()
          if (!picture) throw new HttpError(503, "The screen can't be shown right now.")
          return reply(200, picture, 'image/jpeg')
        }
        case 'POST /v1/home':
          this.host.goHome()
          return reply(204, undefined)
        case 'POST /v1/restart':
          response.once('finish', () => setTimeout(() => this.host.restart(), 150))
          return reply(202, undefined)
        case 'DELETE /v1/pair':
          this.removePhone(phone.id)
          return reply(204, undefined)
        default:
          throw new HttpError(404, 'There is nothing at that address.')
      }
    } catch (error) {
      if (response.headersSent) return void response.destroy()
      if (error instanceof HttpError) reply(error.status, { error: error.message })
      else if (error instanceof BadRequest) reply(400, { error: error.message })
      else {
        console.error('Phone request failed', error)
        reply(500, { error: 'Something went wrong on the display.' })
      }
      // Whatever is left of a body we refused isn't worth reading.
      if (!request.complete) request.destroy()
    }
  }

  private pair(body: unknown): { id: string; key: string; name: string } {
    const { code, name } = (body ?? {}) as { code?: unknown; name?: unknown }
    if (typeof code !== 'string' || typeof name !== 'string' || !name.trim() || name.length > 60) {
      throw new BadRequest('Send the code and a name for this phone.')
    }
    if (!this.pairing || Date.now() > this.pairing.expiresAt || !same(this.pairing.codeHash, hash(code))) {
      throw new HttpError(403, 'That code has expired. Start pairing again on the display.')
    }
    const key = randomBytes(32).toString('base64url')
    const phone = { id: randomUUID(), name: name.trim(), keyHash: hash(key), pairedAt: Date.now() }
    this.host.saveRemoteSettings({ phones: [...this.host.getRemoteSettings().phones, phone] })
    this.stopPairing()
    return { id: phone.id, key, name: this.host.getState().device.name }
  }

  private upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => {})
    const path = (request.url ?? '').split('?')[0]
    const phone = this.phoneFor(request)
    if (path !== '/v1/events' || !phone) {
      const status = phone ? '404 Not Found' : '401 Unauthorized'
      return void socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    }
    this.sockets.handleUpgrade(request, socket, head, (connection) => {
      const status = { id: phone.id, alive: true }
      this.connected.set(connection, status)
      connection.on('pong', () => (status.alive = true))
      connection.on('error', () => {})
      connection.on('close', () => {
        this.connected.delete(connection)
        this.changed()
      })
      connection.send(JSON.stringify(this.host.getState()))
      this.changed()
    })
  }

  /** Phones leave without saying so when they lose signal. */
  private checkPulse(): void {
    for (const [socket, status] of this.connected) {
      if (!status.alive) socket.terminate()
      status.alive = false
      socket.ping()
    }
  }
}

/** Runs something that can refuse, such as one timer too many. */
const refusing = <T>(work: () => T): Promise<T> => trying(async () => work(), 409)

/** Runs something whose errors are already written for people. */
async function trying<T>(work: () => Promise<T>, status = 502): Promise<T> {
  try {
    return await work()
  } catch (error) {
    throw new HttpError(status, error instanceof Error ? error.message : "That didn't work. Try again.")
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  if (!/^application\/json\b/i.test(request.headers['content-type'] ?? '')) throw new HttpError(415, 'Send JSON.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY) throw new HttpError(413, 'That is too much to send at once.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new BadRequest("That isn't valid JSON.")
  }
}
