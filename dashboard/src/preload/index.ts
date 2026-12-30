import { contextBridge, ipcRenderer } from 'electron'
import type { DashboardApi } from '../shared/types'

function listen<T>(channel: string) {
  return (listener: (value: T) => void) => {
    const handler = (_event: unknown, value: T) => listener(value)
    ipcRenderer.on(channel, handler)
    return () => void ipcRenderer.off(channel, handler)
  }
}

const api: DashboardApi = {
  getHome: () => ipcRenderer.invoke('home:get'),
  onHome: listen('home'),
  setLight: (id, change) => ipcRenderer.invoke('home:light', id, change),

  getWeather: () => ipcRenderer.invoke('weather:get'),
  onWeather: listen('weather'),
  searchPlaces: (query) => ipcRenderer.invoke('weather:places', query),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  onSettings: listen('settings'),
  getPipelines: () => ipcRenderer.invoke('home:pipelines'),

  getSystem: () => ipcRenderer.invoke('system:get'),
  onSystem: listen('system'),
  changeSystem: (patch) => ipcRenderer.invoke('system:change', patch),
  setBacklight: (percent) => ipcRenderer.send('system:backlight', percent),

  getRemote: () => ipcRenderer.invoke('remote:get'),
  onRemote: listen('remote'),
  setRemoteEnabled: (enabled) => ipcRenderer.invoke('remote:enable', enabled),
  checkRemoteAddress: () => ipcRenderer.invoke('remote:address'),
  startPairing: () => ipcRenderer.invoke('remote:pair'),
  stopPairing: () => ipcRenderer.invoke('remote:stop-pairing'),
  removePhone: (id) => ipcRenderer.invoke('remote:remove', id),

  getTimers: () => ipcRenderer.invoke('timers:get'),
  onTimers: listen('timers'),
  startTimer: (seconds, label) => ipcRenderer.invoke('timers:start', seconds, label),
  changeTimer: (id, patch) => ipcRenderer.invoke('timers:change', id, patch),
  stopTimer: (id) => ipcRenderer.invoke('timers:stop', id),

  onShow: listen('show'),

  startVoice: () => ipcRenderer.invoke('voice:start'),
  sendAudio: (chunk) => ipcRenderer.send('voice:audio', chunk),
  finishSpeaking: () => ipcRenderer.send('voice:finish'),
  cancelVoice: () => ipcRenderer.send('voice:cancel'),
  askText: (text) => ipcRenderer.send('voice:text', text),
  onVoice: listen('voice')
}

contextBridge.exposeInMainWorld('dashboard', api)
