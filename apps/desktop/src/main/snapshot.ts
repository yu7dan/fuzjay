import { writeFile } from 'node:fs/promises'
import type { BrowserWindow } from 'electron';
import { app } from 'electron'
import { sendRoute } from './windows.js'

/**
 * Development aid: render one window off screen, save a PNG, quit. Lets UI checks run without
 * putting windows on the developer's screen. Enabled only by FUZJAY_SNAPSHOT=<file.png>.
 */
export async function snapshot(create: () => BrowserWindow, out: string, route: string | undefined, waitMs: number): Promise<void> {
  const win = create()
  win.hide()
  await new Promise<void>((resolve) => win.webContents.once('did-finish-load', () => { resolve() }))
  if (route !== undefined) sendRoute(win, route)
  await new Promise((r) => setTimeout(r, waitMs))
  const image = await win.webContents.capturePage()
  await writeFile(out, image.toPNG())
  app.exit(0)
}
