import { join } from 'node:path'
import { BrowserWindow, nativeTheme, screen, type Rectangle } from 'electron'
import { CHANNEL } from '../shared/bridge.js'

const isMac = process.platform === 'darwin'
const POPOVER = { width: 340, height: 420 }

/** Renderer entry: the Vite dev server while developing, the built files otherwise. */
function load(win: BrowserWindow, view: 'main' | 'popover'): void {
  const dev = process.env.FUZJAY_RENDERER_URL
  if (dev !== undefined) void win.loadURL(`${dev}#${view}`)
  else void win.loadFile(join(import.meta.dirname, 'renderer', 'index.html'), { hash: view })
}

const webPreferences = (): Electron.WebPreferences => ({
  preload: join(import.meta.dirname, 'preload.cjs'),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  spellcheck: false,
  backgroundThrottling: false,
})

const background = (): string => (nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff')

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1100,
    height: 690,
    minWidth: 640,
    minHeight: 460,
    show: false,
    title: 'Fuzjay',
    backgroundColor: background(),
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 18 } }
      : { titleBarStyle: 'hidden' as const, titleBarOverlay: { color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#f0f0f0' : '#0a0a0a', height: 32 } }),
    webPreferences: webPreferences(),
  })
  load(win, 'main')
  win.once('ready-to-show', () => {
    win.show()
  })
  return win
}

export function createPopover(): BrowserWindow {
  const win = new BrowserWindow({
    ...POPOVER,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    hasShadow: true,
    ...(isMac ? { vibrancy: 'popover' as const, visualEffectState: 'active' as const } : { backgroundColor: background() }),
    webPreferences: webPreferences(),
  })
  load(win, 'popover')
  win.on('blur', () => {
    if (!win.webContents.isDevToolsOpened()) win.hide()
  })
  return win
}

/** Place the popover under the tray icon (macOS) or above it (Windows taskbar at the bottom). */
export function placePopover(win: BrowserWindow, tray: Rectangle): void {
  const display = screen.getDisplayNearestPoint({ x: tray.x, y: tray.y }).workArea
  const x = Math.round(Math.min(Math.max(tray.x + tray.width / 2 - POPOVER.width / 2, display.x + 8), display.x + display.width - POPOVER.width - 8))
  const below = tray.y < display.y + display.height / 2
  const y = below ? tray.y + tray.height + 6 : tray.y - (win.getSize()[1] ?? POPOVER.height) - 6
  win.setPosition(x, Math.round(y), false)
}

/** Ask a window to show a route, e.g. `project/<id>`. */
export function sendRoute(win: BrowserWindow, route: string): void {
  win.webContents.send(CHANNEL.route, route)
}
