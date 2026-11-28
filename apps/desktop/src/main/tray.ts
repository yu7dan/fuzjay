import { join } from 'node:path'
import { app, nativeImage, Tray, type NativeImage } from 'electron'

export type TrayState = 'sync' | 'syncing' | 'diverged' | 'off'

const assets = (): string => (app.isPackaged ? join(process.resourcesPath, 'assets') : join(app.getAppPath(), 'assets'))

function icon(state: TrayState): NativeImage {
  // `…Template.png` (+ `@2x`) lets macOS tint it for light/dark menu bars.
  const image = nativeImage.createFromPath(join(assets(), `tray-${state}Template.png`))
  image.setTemplateImage(true)
  return image
}

/** The menu-bar / system-tray icon. While syncing it breathes between the joined and parted tally. */
export class StatusTray {
  readonly tray: Tray
  private timer: NodeJS.Timeout | null = null

  constructor(onClick: () => void) {
    this.tray = new Tray(icon('sync'))
    this.tray.setToolTip('Fuzjay')
    this.tray.on('click', onClick)
    this.tray.on('right-click', onClick)
  }

  show(state: TrayState): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    this.tray.setImage(icon(state === 'syncing' ? 'syncing' : state))
    if (state !== 'syncing') return
    let parted = true
    this.timer = setInterval(() => {
      parted = !parted
      this.tray.setImage(icon(parted ? 'syncing' : 'sync'))
    }, 800)
  }
}
