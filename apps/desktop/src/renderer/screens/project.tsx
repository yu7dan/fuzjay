import { Folder, GitBranch, Terminal } from 'lucide-react'
import { bridge } from '../data/bridge'
import type { ProjectTab } from '../data/route'
import { useShared } from '../shell/context'
import { Button } from '../ui/controls'
import { Ico } from '../ui/icons'
import { Tally } from '../ui/tally'
import { useToast } from '../ui/toast'
import { EnvironmentTab } from './environment'
import { SessionsTab } from './sessions'

const TABS: readonly (readonly [ProjectTab, string])[] = [['sessions', 'Sessions'], ['environment', 'Environment']]

function Away({ id, name }: { id: string; name: string }): React.JSX.Element {
  const { refresh } = useShared()
  const toast = useToast()
  const bring = async (): Promise<void> => {
    const root = await bridge.pickFolder()
    if (root === null) return
    const r = await bridge.call('projects.mount', { id, root })
    if (r.ok) refresh()
    else toast(r.error.message)
  }
  return (
    <>
      <div className="ph"><h2>{name}</h2><Tally state="off" /><span className="sub">on another device</span></div>
      <div className="empty" style={{ alignItems: 'flex-start', textAlign: 'left', padding: '36px 32px' }}>
        <span className="fg3"><Ico icon={Folder} className="dash" /></span>
        <h3>Not on this device yet</h3>
        <p>{name} was added on another device. Choose where it lives here — an existing checkout, or an empty folder to clone into — and its sessions resume with this device's paths.</p>
        <div style={{ marginTop: 14 }}><Button kind="pri" onClick={() => void bring()}>Bring to this device…</Button></div>
      </div>
    </>
  )
}

export function ProjectScreen({ id, tab }: { id: string; tab: ProjectTab }): React.JSX.Element {
  const { mounted, available, go } = useShared()
  const project = mounted.find((p) => p.id === id)
  if (project === undefined) {
    const away = available.find((p) => p.id === id)
    return away === undefined ? <div className="empty"><p>This project is no longer in your account.</p></div> : <Away id={away.id} name={away.name} />
  }
  return (
    <>
      <div className="ph">
        <h2>{project.name}</h2>
        <Tally />
        <span className="sub"><span className="mono selectable">{project.root}</span></span>
        <span className="acts"><Button kind="q" small title="Coming soon"><Ico icon={Terminal} small />Open in terminal</Button></span>
      </div>
      <div className="tabs">
        {TABS.map(([t, label]) => (
          <button key={t} type="button" className="tab" aria-selected={t === tab} onClick={() => { go({ name: 'project', id, tab: t }) }}>{label}</button>
        ))}
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center' }} className="fg3"><Ico icon={GitBranch} small /></span>
      </div>
      {tab === 'sessions' ? <SessionsTab project={project} /> : <EnvironmentTab projectId={project.id} />}
    </>
  )
}
