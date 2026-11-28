import { contextBridge, ipcRenderer } from 'electron'
import { CHANNEL, type FuzjayBridge } from '../shared/bridge.js'

/** Exposes `window.fuzjay`: the only way a Fuzjay window talks to the rest of the system. */
const bridge: FuzjayBridge = {
  platform: process.platform === 'darwin' || process.platform === 'win32' ? process.platform : 'linux',
  call: (method, params) => ipcRenderer.invoke(CHANNEL.call, method, params),
  resume: (projectId, key) => ipcRenderer.invoke(CHANNEL.resume, projectId, key),
  pickFolder: () => ipcRenderer.invoke(CHANNEL.pickFolder),
  openMain: (route) => {
    ipcRenderer.send(CHANNEL.openMain, route)
  },
  fitHeight: (height) => {
    ipcRenderer.send(CHANNEL.fitHeight, height)
  },
  setTheme: (mode) => {
    ipcRenderer.send(CHANNEL.setTheme, mode)
  },
  onRoute: (listener) => {
    const handler = (_e: Electron.IpcRendererEvent, route: string): void => {
      listener(route)
    }
    ipcRenderer.on(CHANNEL.route, handler)
    return () => ipcRenderer.removeListener(CHANNEL.route, handler)
  },
  quit: () => {
    ipcRenderer.send(CHANNEL.quit)
  },
}

contextBridge.exposeInMainWorld('fuzjay', bridge)
