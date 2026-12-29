import { statfs } from 'node:fs/promises'
import type { SystemControl, SystemPatch, SystemReadings, SystemState } from '../shared/types'

/**
 * What the device underneath can really do. Every part is optional, and any that's missing is pretended.
 * To make one real, add its function to `linux` below. Nothing else has to change.
 */
export interface SystemDriver {
  /** 0 to 100. Once this exists, the dashboard stops shading the picture. */
  setBacklight?(percent: number): Promise<void>
  /** 0 to 100. Once this exists, the dashboard plays answers at full volume and leaves loudness to the system. */
  setVolume?(percent: number): Promise<void>
  setMicMuted?(muted: boolean): Promise<void>
  setScreenOn?(on: boolean): Promise<void>
  setBluetooth?(on: boolean): Promise<void>
  readWifi?(): Promise<SystemReadings['wifi']>
  readTemperature?(): Promise<SystemReadings['temperature']>
  readBattery?(): Promise<SystemReadings['battery']>
  readUpdates?(): Promise<SystemReadings['updates']>
  installUpdates?(): Promise<void>
  reboot?(): Promise<void>
  shutDown?(): Promise<void>
}

/** The Pixelbook. Empty until each one has been tried on it. */
const linux: SystemDriver = {}

export const driverHere: SystemDriver = process.platform === 'linux' ? linux : {}

const NEEDS: Record<SystemControl, keyof SystemDriver> = {
  backlight: 'setBacklight',
  volume: 'setVolume',
  micMuted: 'setMicMuted',
  screenOn: 'setScreenOn',
  bluetooth: 'setBluetooth',
  wifi: 'readWifi',
  temperature: 'readTemperature',
  battery: 'readBattery',
  updates: 'readUpdates',
  installUpdates: 'installUpdates',
  reboot: 'reboot',
  shutDown: 'shutDown'
}

/** Made up, so the phone app has something to show. */
const PRETEND: SystemReadings = {
  wifi: { network: 'Pretend Wi-Fi', signal: 80 },
  temperature: 41,
  battery: { percent: 82, charging: true },
  storage: null,
  updates: 2
}

export type SystemAction = 'reboot' | 'shutDown' | 'installUpdates'

interface Switches {
  micMuted: boolean
  bluetooth: boolean
}

interface Options {
  driver?: SystemDriver
  /** Switches as they were left, so a restart never unmutes the microphone. */
  switches: Switches
  onSwitches: (switches: Switches) => void
  onChange: (state: SystemState) => void
}

export class System {
  state: SystemState
  private readonly driver: SystemDriver
  private timer: NodeJS.Timeout | undefined

  constructor(private readonly options: Options) {
    this.driver = options.driver ?? driverHere
    this.state = {
      ...PRETEND,
      simulated: (Object.keys(NEEDS) as SystemControl[]).filter((control) => !this.driver[NEEDS[control]]),
      ...options.switches,
      screenOn: true
    }
  }

  /** Puts the saved switches to work, then keeps the readings fresh. */
  async start(): Promise<void> {
    const { micMuted, bluetooth } = this.state
    await this.quietly('microphone', this.driver.setMicMuted?.(micMuted))
    await this.quietly('Bluetooth', this.driver.setBluetooth?.(bluetooth))
    await this.read()
    this.timer = setInterval(() => void this.read(), 60_000)
  }

  stop(): void {
    clearInterval(this.timer)
  }

  /** Brightness and volume are settings, so they're only passed on here. */
  async setBacklight(percent: number): Promise<void> {
    await this.quietly('backlight', this.driver.setBacklight?.(percent))
  }

  async setVolume(percent: number): Promise<void> {
    await this.quietly('volume', this.driver.setVolume?.(percent))
  }

  async change(patch: SystemPatch): Promise<void> {
    const { micMuted, bluetooth, screenOn } = patch
    try {
      if (micMuted !== undefined) {
        await this.driver.setMicMuted?.(micMuted)
        this.update({ micMuted })
      }
      if (bluetooth !== undefined) {
        await this.driver.setBluetooth?.(bluetooth)
        this.update({ bluetooth })
      }
      if (screenOn !== undefined) {
        await this.driver.setScreenOn?.(screenOn)
        this.update({ screenOn })
      }
    } catch (error) {
      console.error('System change failed', error)
      throw new Error("The device wouldn't do that. Check the dashboard's log for the reason.")
    }
  }

  async run(action: SystemAction): Promise<void> {
    if (!this.driver[action]) return console.log(`Pretend: ${action}`)
    await this.quietly(action, this.driver[action]())
  }

  private update(next: Partial<SystemState>): void {
    const { micMuted, bluetooth } = this.state
    this.state = { ...this.state, ...next }
    if (micMuted !== this.state.micMuted || bluetooth !== this.state.bluetooth) {
      this.options.onSwitches({ micMuted: this.state.micMuted, bluetooth: this.state.bluetooth })
    }
    this.options.onChange(this.state)
  }

  private async read(): Promise<void> {
    const { driver } = this
    /** A reading that fails is unknown, never the made-up one. */
    const reading = async <T>(real: (() => Promise<T>) | undefined, pretend: T): Promise<T | null> =>
      real ? real.call(driver).catch(() => null) : pretend
    const [wifi, temperature, battery, updates, storage] = await Promise.all([
      reading(driver.readWifi, PRETEND.wifi),
      reading(driver.readTemperature, PRETEND.temperature),
      reading(driver.readBattery, PRETEND.battery),
      reading(driver.readUpdates, PRETEND.updates),
      readStorage()
    ])
    const next = { wifi, temperature, battery, updates, storage }
    const before = Object.fromEntries(Object.keys(next).map((key) => [key, this.state[key as keyof SystemReadings]]))
    if (JSON.stringify(next) !== JSON.stringify(before)) this.update(next)
  }

  private async quietly(what: string, work: Promise<void> | undefined): Promise<void> {
    await work?.catch((error) => console.error(`Couldn't change the ${what}`, error))
  }
}

/** Works the same everywhere, so this one is already real. In whole gigabytes. */
async function readStorage(): Promise<SystemReadings['storage']> {
  try {
    const { bavail, blocks, bsize } = await statfs('/')
    return { free: Math.round((bavail * bsize) / 1e9), total: Math.round((blocks * bsize) / 1e9) }
  } catch {
    return null
  }
}
