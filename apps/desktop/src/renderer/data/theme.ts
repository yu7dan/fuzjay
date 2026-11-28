import type { ThemeMode } from '../../shared/bridge'
import { bridge } from './bridge'

export type Palette = 'neutral' | 'github'

const KEY = 'fuzjay.appearance'
const media = matchMedia('(prefers-color-scheme: dark)')

export interface Appearance {
  readonly mode: ThemeMode
  readonly palette: Palette
}

export function readAppearance(): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>
    return { mode: saved.mode ?? 'system', palette: saved.palette ?? 'neutral' }
  } catch {
    return { mode: 'system', palette: 'neutral' }
  }
}

/** Put the resolved theme on <html>; native chrome follows through the bridge. */
export function applyTheme(next?: Appearance): void {
  const a = next ?? readAppearance()
  if (next !== undefined) localStorage.setItem(KEY, JSON.stringify(next))
  const dark = a.mode === 'dark' || (a.mode === 'system' && media.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.dataset.palette = a.palette
  bridge.setTheme(a.mode)
}

media.addEventListener('change', () => {
  applyTheme()
})
// Another window (popover ↔ main) changed the appearance.
addEventListener('storage', (e) => {
  if (e.key === KEY) applyTheme()
})
