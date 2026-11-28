import type { FuzjayBridge } from '../../shared/bridge'

declare global {
  interface Window {
    readonly fuzjay?: FuzjayBridge
  }
}

/** Without Electron (a plain browser preview) every call fails cleanly instead of crashing. */
const offline: FuzjayBridge = {
  platform: 'darwin',
  call: () => Promise.resolve({ ok: false, error: { code: 'FJ-APP-000', message: 'Not running inside Fuzjay.' } }),
  resume: () => Promise.resolve({ ok: false, error: { code: 'FJ-APP-000', message: 'Not running inside Fuzjay.' } }),
  pickFolder: () => Promise.resolve(null),
  openMain: () => undefined,
  fitHeight: () => undefined,
  setTheme: () => undefined,
  onRoute: () => () => undefined,
  quit: () => undefined,
}

export const bridge: FuzjayBridge = window.fuzjay ?? offline
