import { app, nativeTheme, type BrowserWindow } from 'electron'
import { DaemonLink } from './daemon.js'
import { registerIpc } from './ipc.js'
import { snapshot } from './snapshot.js'
import { StatusTray, type TrayState } from './tray.js'
import { createMainWindow, createPopover, placePopover, sendRoute } from './windows.js'

/**
 * Fuzjay lives in the menu bar (system tray on Windows). The main window opens on demand;
 * closing it keeps the app running. Sync itself runs in the background daemon, not here.
 */
const link = new DaemonLink()
let mainWindow: BrowserWindow | null = null
let popover: BrowserWindow | null = null
let tray: StatusTray | null = null

function openMain(route?: string): void {
  popover?.hide()
  if (mainWindow === null || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow()
    mainWindow.on('closed', () => {
      mainWindow = null
      if (process.platform === 'darwin') app.dock?.hide()
    })
    if (route !== undefined) mainWindow.webContents.once('did-finish-load', () => {
      if (mainWindow !== null) sendRoute(mainWindow, route)
    })
  } else {
    if (route !== undefined) sendRoute(mainWindow, route)
    mainWindow.show()
    mainWindow.focus()
  }
  if (process.platform === 'darwin') void app.dock?.show()
}

function togglePopover(): void {
  if (tray === null) return
  popover ??= createPopover()
  if (popover.isVisible()) {
    popover.hide()
    return
  }
  placePopover(popover, tray.tray.getBounds())
  popover.show()
  popover.focus()
}

/** The tray reflects the daemon: off when unreachable, syncing right after a sync, joined otherwise. */
async function refreshTray(): Promise<void> {
  const client = await link.get()
  let state: TrayState = 'off'
  if (client !== null) {
    const status = await client.call('status', {})
    if (!status.ok) link.drop()
    else state = status.value.lastSyncAtMs !== null && Date.now() - status.value.lastSyncAtMs < 3000 ? 'syncing' : 'sync'
  }
  tray?.show(state)
}

if (!app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => {
  openMain()
})
app.on('window-all-closed', () => {
  // Stay in the menu bar.
})
app.on('activate', () => {
  openMain()
})

void app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock?.hide()
  registerIpc({ link, openMain, parent: () => mainWindow ?? popover })
  const shot = process.env.FUZJAY_SNAPSHOT
  if (shot !== undefined) {
    if (process.env.FUZJAY_SNAPSHOT_THEME === 'dark') nativeTheme.themeSource = 'dark'
    const popoverShot = process.env.FUZJAY_SNAPSHOT_ROUTE === 'popover'
    void snapshot(popoverShot ? createPopover : createMainWindow, shot, popoverShot ? undefined : process.env.FUZJAY_SNAPSHOT_ROUTE, Number(process.env.FUZJAY_SNAPSHOT_WAIT ?? 2500))
    return
  }
  tray = new StatusTray(togglePopover)
  void refreshTray()
  setInterval(() => void refreshTray(), 5000)
  if (process.env.FUZJAY_OPEN_MAIN === '1') openMain()
})
