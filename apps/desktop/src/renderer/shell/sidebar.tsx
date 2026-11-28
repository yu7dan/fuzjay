import { Activity, ChevronLeft, Cpu, Folder, House, Info, Laptop, Plus, Search, Settings, SlidersHorizontal } from 'lucide-react'
import type { Route, SettingsSection } from '../data/route'
import { DeviceMark, Ico } from '../ui/icons'
import { Tally } from '../ui/tally'
import { useShared } from './context'

const SECTIONS: readonly (readonly [SettingsSection, string, typeof Cpu])[] = [
  ['general', 'General', SlidersHorizontal],
  ['devices', 'Devices', Laptop],
  ['agents', 'Agents', Cpu],
  ['about', 'About', Info],
]

function Nav({ on, onClick, icon, label, extra }: { on: boolean; onClick: () => void; icon: React.JSX.Element; label: string; extra?: React.JSX.Element | undefined }): React.JSX.Element {
  return (
    <div className={`nav ${on ? 'cur' : ''}`} title={label} onClick={onClick}>
      {icon}
      <span className="nl">{label}</span>
      {extra}
    </div>
  )
}

function ThisDevice({ onClick, gear }: { onClick?: () => void; gear: boolean }): React.JSX.Element {
  const { status, devices } = useShared()
  const me = devices.find((d) => d.thisDevice)
  return (
    <div className={`me ${gear ? '' : 'cur-me'}`} title="Settings" onClick={onClick}>
      {me !== undefined && status?.device != null ? <DeviceMark id={me.id} devices={devices} /> : <Ico icon={Laptop} />}
      <div className="nl">
        <div style={{ fontWeight: 500 }}>{me?.name ?? 'This device'}</div>
        <div className="fg3">this device</div>
      </div>
      {gear && <span className="gear nl"><Ico icon={Settings} /></span>}
    </div>
  )
}

/** Settings take over the sidebar; "Back" returns to the app. */
export function SettingsSidebar({ section }: { section: SettingsSection }): React.JSX.Element {
  const { go, devices } = useShared()
  return (
    <aside className="side">
      <Nav on={false} onClick={() => { go({ name: 'home' }) }} icon={<Ico icon={ChevronLeft} />} label="Back to Fuzjay" />
      <div className="grp"><span className="nl">Settings</span></div>
      {SECTIONS.map(([id, label, icon]) => (
        <Nav key={id} on={section === id} onClick={() => { go({ name: 'settings', section: id }) }} icon={<Ico icon={icon} />} label={label} extra={id === 'devices' ? <span className="c num">{devices.length}</span> : undefined} />
      ))}
      <ThisDevice gear={false} />
    </aside>
  )
}

export function Sidebar({ route }: { route: Route }): React.JSX.Element {
  const { go, mounted, available } = useShared()
  const projectId = route.name === 'project' ? route.id : null
  return (
    <aside className="side">
      <div className="search" title="Search"><Ico icon={Search} small /><span className="nl">Search</span><span className="kbd nl">⌘K</span></div>
      <Nav on={route.name === 'home'} onClick={() => { go({ name: 'home' }) }} icon={<Ico icon={House} />} label="Home" />
      <Nav on={route.name === 'activity'} onClick={() => { go({ name: 'activity' }) }} icon={<Ico icon={Activity} />} label="Activity" />
      <div className="grp">
        <span className="nl">Projects</span>
        <span className="add" title="Add project" onClick={() => { go({ name: 'home' }) }}><Ico icon={Plus} small /></span>
      </div>
      {mounted.length === 0 && available.length === 0 && <div className="nav-empty nl">No projects yet</div>}
      {mounted.map((p) => (
        <Nav key={p.id} on={projectId === p.id} onClick={() => { go({ name: 'project', id: p.id, tab: 'sessions' }) }} icon={<span className="pico"><Ico icon={Folder} /><Tally size={7} /></span>} label={p.name} extra={<Tally size={9} />} />
      ))}
      {available.map((p) => (
        <Nav key={p.id} on={projectId === p.id} onClick={() => { go({ name: 'project', id: p.id, tab: 'sessions' }) }} icon={<span className="pico"><Ico icon={Folder} className="dash" /><Tally state="off" size={7} /></span>} label={p.name} extra={<Tally state="off" size={9} />} />
      ))}
      <ThisDevice gear onClick={() => { go({ name: 'settings', section: 'general' }) }} />
    </aside>
  )
}
