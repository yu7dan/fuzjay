import { useState } from 'react'
import { Check, Lock, Plus, TriangleAlert } from 'lucide-react'
import type { ThemeMode } from '../../shared/bridge'
import { bridge } from '../data/bridge'
import type { SettingsSection } from '../data/route'
import { applyTheme, readAppearance, type Appearance, type Palette } from '../data/theme'
import { useApi } from '../data/use-api'
import { useShared } from '../shell/context'
import { Banner, PageHead, Seg, SetRow, Switch } from '../ui/controls'
import { AgentMark, DeviceMark, Ico } from '../ui/icons'
import { PairSheet } from './pair-sheet'

const TITLES: Readonly<Record<SettingsSection, string>> = { general: 'General', devices: 'Devices', agents: 'Agents', about: 'About' }
const Body = ({ children }: { children: React.ReactNode }): React.JSX.Element => <div className="scroll"><div style={{ maxWidth: 640, padding: '20px 28px 28px' }}>{children}</div></div>

function General(): React.JSX.Element {
  const [a, setA] = useState<Appearance>(readAppearance)
  const update = (next: Appearance): void => {
    setA(next)
    applyTheme(next)
  }
  return (
    <Body>
      <div className="setgrp">Appearance</div>
      <SetRow title="Theme" detail="Follows the system by default.">
        <Seg<ThemeMode> value={a.mode} onChange={(mode) => { update({ ...a, mode }) }} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} />
      </SetRow>
      <SetRow title="Palette" detail="Neutral is quiet greys; GitHub is the blue-grey family.">
        <Seg<Palette> value={a.palette} onChange={(palette) => { update({ ...a, palette }) }} options={[['neutral', <><i className="sw8" style={{ background: '#737373' }} />Neutral</>], ['github', <><i className="sw8" style={{ background: '#539bf5' }} />GitHub</>]]} />
      </SetRow>
      <div className="setgrp">Account</div>
      <SetRow title="No sign-in" detail="Your account lives on your devices. A Fuzjay Cloud sign-in, if you ever want one, will appear here." />
    </Body>
  )
}

function Devices(): React.JSX.Element {
  const { devices } = useShared()
  const [pairing, setPairing] = useState(false)
  return (
    <>
      <PageHead title="Devices" sub="Every device holds its own keys. There is no server account." actions={<button type="button" className="btn sm pri" onClick={() => { setPairing(true) }}><Ico icon={Plus} small />Add device</button>} />
      <div className="scroll">
        <table className="tbl">
          <thead><tr><th>Device</th><th>System</th><th>Connection</th><th>Added</th></tr></thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.id}>
                <td><DeviceMark id={d.id} devices={devices} /> <b style={{ fontWeight: 500, marginLeft: 6 }}>{d.name}</b> {d.thisDevice && <span className="pill">This device</span>}</td>
                <td className="fg2">{{ darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[d.os]}</td>
                <td className="fg2">{d.thisDevice ? '—' : d.connected ? <span className="c-green">direct</span> : 'not connected'}</td>
                <td className="fg2">{new Date(d.addedAtMs).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pairing && <PairSheet onClose={() => { setPairing(false) }} />}
    </>
  )
}

function Agents(): React.JSX.Element {
  const access = useApi('agents.access', {})
  const awareness = useApi('awareness.status', {})
  const set = async (enabled: boolean): Promise<void> => {
    await bridge.call('awareness.set', { enabled })
    awareness.refresh()
  }
  const anyOn = awareness.data?.agents.some((x) => x.enabled) ?? false
  return (
    <Body>
      <div className="setgrp">On this device</div>
      {(access.data ?? []).map((x) => (
        <div key={x.agent} className="arow2">
          <AgentMark agent={x.agent} large />
          <div className="grow"><div className="t">{x.name}</div><div className="s">{x.access.detail}</div></div>
          {x.access.ready ? <span className="pill green"><Ico icon={Check} small />Ready</span> : <span className="pill orange"><Ico icon={TriangleAlert} small />{x.access.fix ?? 'Needs setup'}</span>}
        </div>
      ))}
      <div className="setgrp">Awareness</div>
      <SetRow title="Tell agents what happened elsewhere" detail="A short note at the start of a session and before prompts when something new happened on another device.">
        <Switch label="Awareness" on={anyOn} onChange={(on) => void set(on)} />
      </SetRow>
      <div className="setgrp">Logins</div>
      <Banner icon={<Ico icon={Lock} />}>Fuzjay never syncs sign-ins or API keys. It checks they exist on each device, and tells you when one is missing.</Banner>
    </Body>
  )
}

function About(): React.JSX.Element {
  const { status } = useShared()
  return (
    <Body>
      <div className="kv">
        <span className="k">Version</span><span>{status?.version ?? '—'}</span>
        <span className="k">Device ID</span><span className="mono selectable">{status?.device ?? '—'}</span>
        <span className="k">Backup location</span><span className="mono selectable">{status?.storage ?? '—'}</span>
        <span className="k">License</span><span>Apache-2.0</span>
      </div>
    </Body>
  )
}

export function SettingsScreen({ section }: { section: SettingsSection }): React.JSX.Element {
  if (section === 'devices') return <Devices />
  return (
    <>
      <PageHead title={TITLES[section]} />
      {section === 'general' ? <General /> : section === 'agents' ? <Agents /> : <About />}
    </>
  )
}
