import { afterEach, expect, test, vi } from 'vitest'
import { System, type SystemDriver } from '../src/main/system'

let system: System
const make = (driver: SystemDriver = {}, switches = { micMuted: false, bluetooth: false }) => {
  const onSwitches = vi.fn()
  const onChange = vi.fn()
  system = new System({ driver, switches, onSwitches, onChange })
  return { onSwitches, onChange }
}
afterEach(() => {
  system.stop()
  vi.restoreAllMocks()
})

test('with nothing real underneath, everything is marked as pretend', async () => {
  make()
  expect(system.state.simulated).toHaveLength(12)
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  await system.run('shutDown')
  expect(log).toHaveBeenCalledWith('Pretend: shutDown')
})

test('pretend switches still remember, and are saved for next time', async () => {
  const { onSwitches, onChange } = make()
  await system.change({ micMuted: true })
  await system.change({ screenOn: false })
  expect(system.state).toMatchObject({ micMuted: true, screenOn: false })
  expect(onSwitches.mock.calls).toEqual([[{ micMuted: true, bluetooth: false }]])
  expect(onChange).toHaveBeenCalledTimes(2)
})

test('adding a real one takes it off the pretend list, and uses it', async () => {
  const driver = { setMicMuted: vi.fn(async () => {}), reboot: vi.fn(async () => {}), readTemperature: async () => 55 }
  make(driver, { micMuted: true, bluetooth: false })
  for (const control of ['micMuted', 'reboot', 'temperature']) expect(system.state.simulated).not.toContain(control)
  await system.start()
  // Muted before the restart, so muted after it.
  expect(driver.setMicMuted).toHaveBeenCalledWith(true)
  expect(system.state.temperature).toBe(55)
  await system.run('reboot')
  expect(driver.reboot).toHaveBeenCalledOnce()
})

test('a real one that fails changes nothing, and never falls back to made-up readings', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const no = async () => {
    throw new Error('nope')
  }
  const { onSwitches } = make({ setMicMuted: no, readTemperature: no, setVolume: no })
  await system.start()
  await system.setVolume(10)
  await expect(system.change({ micMuted: true })).rejects.toThrow("wouldn't do that")
  expect(system.state.micMuted).toBe(false)
  expect(onSwitches).not.toHaveBeenCalled()
  expect(system.state.temperature).toBeNull()
})
