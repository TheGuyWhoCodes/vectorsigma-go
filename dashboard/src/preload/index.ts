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
  getPipelines: () => ipcRenderer.invoke('home:pipelines'),

  startVoice: () => ipcRenderer.invoke('voice:start'),
  sendAudio: (chunk) => ipcRenderer.send('voice:audio', chunk),
  finishSpeaking: () => ipcRenderer.send('voice:finish'),
  cancelVoice: () => ipcRenderer.send('voice:cancel'),
  onVoice: listen('voice')
}

contextBridge.exposeInMainWorld('dashboard', api)
