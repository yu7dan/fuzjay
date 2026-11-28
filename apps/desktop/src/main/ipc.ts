import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import type { ApiError, ApiMethod } from '@fuzjay/api'
import { CHANNEL, RENDERER_METHODS, type BridgeResult, type ThemeMode } from '../shared/bridge.js'
import type { DaemonLink } from './daemon.js'
import { openInTerminal } from './terminal.js'

const NOT_CONNECTED: ApiError = { code: 'FJ-APP-001', message: 'The Fuzjay background service is not running.' }
const allowed = new Set<string>(RENDERER_METHODS)

async function forward(link: DaemonLink, method: unknown, params: unknown): Promise<BridgeResult<unknown>> {
  if (typeof method !== 'string' || !allowed.has(method)) return { ok: false, error: { code: 'FJ-APP-002', message: 'Method not allowed from a window.' } }
  const client = await link.get()
  if (client === null) return { ok: false, error: NOT_CONNECTED }
  const result = await client.call(method as ApiMethod, (params ?? {}))
  if (!result.ok && result.error.code === 'FJ-API-002') link.drop()
  return result.ok ? { ok: true, value: result.value } : { ok: false, error: result.error }
}

async function resume(link: DaemonLink, projectId: unknown, key: unknown): Promise<BridgeResult<null>> {
  if (typeof projectId !== 'string' || typeof key !== 'string') return { ok: false, error: { code: 'FJ-APP-003', message: 'Bad resume request.' } }
  const client = await link.get()
  if (client === null) return { ok: false, error: NOT_CONNECTED }
  const info = await client.call('sessions.resume', { projectId, key })
  if (!info.ok) return { ok: false, error: info.error }
  return (await openInTerminal(info.value)) ? { ok: true, value: null } : { ok: false, error: { code: 'FJ-APP-004', message: 'Could not open a terminal.' } }
}

export interface IpcHooks {
  readonly link: DaemonLink
  readonly openMain: (route?: string) => void
  readonly parent: () => BrowserWindow | null
}

/** Wire every bridge channel. Inputs from windows are treated as untrusted and checked here. */
export function registerIpc({ link, openMain, parent }: IpcHooks): void {
  ipcMain.handle(CHANNEL.call, (_e, method: unknown, params: unknown) => forward(link, method, params))
  ipcMain.handle(CHANNEL.resume, (_e, projectId: unknown, key: unknown) => resume(link, projectId, key))
  ipcMain.handle(CHANNEL.pickFolder, async () => {
    const win = parent()
    const options: Electron.OpenDialogOptions = { properties: ['openDirectory', 'createDirectory'] }
    const picked = win === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(win, options)
    return picked.canceled ? null : (picked.filePaths[0] ?? null)
  })
  ipcMain.on(CHANNEL.openMain, (_e, route: unknown) => {
    openMain(typeof route === 'string' ? route : undefined)
  })
  ipcMain.on(CHANNEL.setTheme, (_e, mode: unknown) => {
    if (process.env.FUZJAY_SNAPSHOT_THEME !== undefined) return // snapshots pin the theme
    if (mode === 'system' || mode === 'light' || mode === 'dark') nativeTheme.themeSource = mode satisfies ThemeMode
  })
  ipcMain.on(CHANNEL.fitHeight, (e, height: unknown) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (win === null || typeof height !== 'number' || !Number.isFinite(height)) return
    // Non-resizable windows ignore programmatic growth on macOS: allow it for this one call.
    win.setResizable(true)
    win.setContentSize(win.getContentSize()[0] ?? 340, Math.round(Math.min(720, Math.max(120, height))))
    win.setResizable(false)
  })
  ipcMain.on(CHANNEL.quit, () => {
    app.quit()
  })
}
