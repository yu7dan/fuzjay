import type { LucideIcon } from 'lucide-react'
import type { DeviceInfo } from '@fuzjay/api/methods'
import { Laptop, Monitor } from 'lucide-react'
import { AGENT_MARKS, COLOURED_MARKS } from './marks'

/** A 16px stroke icon in the product's weight (1.75 on Lucide's 24px grid). */
export function Ico({ icon: Icon, small = false, className = '' }: { icon: LucideIcon; small?: boolean; className?: string }): React.JSX.Element {
  return (
    <span className={`ico ${small ? 's14' : ''} ${className}`}>
      <Icon size={small ? 14 : 16} strokeWidth={1.75} />
    </span>
  )
}

/** The official mark of an agent; unknown agents get a neutral dot instead of a made-up logo. */
export function AgentMark({ agent, large = false }: { agent: string; large?: boolean }): React.JSX.Element {
  const svg = AGENT_MARKS[agent]
  const cls = `ag ${COLOURED_MARKS.has(agent) ? '' : 'mono-ag'} ${large ? 'lg' : ''}`
  if (svg === undefined) return <span className={cls} title={agent}>•</span>
  // Static, bundled SVG markup (see marks.ts); never user data.
  return <span className={cls} title={agent} dangerouslySetInnerHTML={{ __html: svg }} />
}

const DEVICE_COLORS = ['var(--dev1)', 'var(--dev2)', 'var(--dev3)', 'var(--violet)', 'var(--orange)', 'var(--green)']

/** Stable colour per device: its position in the account (this device first). */
export function deviceColor(id: string, devices: readonly DeviceInfo[]): string {
  const i = devices.findIndex((d) => d.id === id)
  return i < 0 ? 'var(--fg3)' : (DEVICE_COLORS[i % DEVICE_COLORS.length] ?? 'var(--fg3)')
}

const looksDesktop = (name: string): boolean => /\b(mini|imac|studio|desktop|tower|workstation)\b/i.test(name)

/** Computer icon with the device's colour as a small badge in its corner. */
export function DeviceMark({ id, devices, small = false }: { id: string; devices: readonly DeviceInfo[]; small?: boolean }): React.JSX.Element {
  const device = devices.find((d) => d.id === id)
  const Icon = device !== undefined && looksDesktop(device.name) ? Monitor : Laptop
  return (
    <span className={`devi ${small ? 'sm' : ''}`} title={device?.name ?? id.slice(0, 8)}>
      <Icon size={small ? 14 : 16} strokeWidth={1.75} />
      <i style={{ background: deviceColor(id, devices) }} />
    </span>
  )
}
