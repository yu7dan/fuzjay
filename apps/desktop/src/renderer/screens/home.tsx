import { GitBranch, RefreshCw, TriangleAlert } from 'lucide-react'
import { bridge } from '../data/bridge'
import { ago, agentName } from '../data/format'
import { useAllSessions, type ProjectSession } from '../data/use-sessions'
import { useShared } from '../shell/context'
import { Button, PageHead, Pill } from '../ui/controls'
import { AgentMark, DeviceMark, Ico } from '../ui/icons'
import { Split } from '../ui/split'
import { Tally } from '../ui/tally'
import { useToast } from '../ui/toast'
import { AddProject } from './add-project'

function PickRow({ item }: { item: ProjectSession }): React.JSX.Element {
  const { devices, go } = useShared()
  const toast = useToast()
  const { project, session } = item
  const last = session.devices.at(-1)
  const resume = async (): Promise<void> => {
    const r = await bridge.resume(project.id, session.key)
    toast(r.ok ? 'Opened in Terminal' : r.error.message)
  }
  return (
    <div className="row" style={{ minHeight: 44 }} onDoubleClick={() => { go({ name: 'project', id: project.id, tab: 'sessions' }) }}>
      <AgentMark agent={session.agent} />
      <div className="grow">
        <div className="t">{session.title ?? `${agentName(session.agent)} session`}</div>
        <div className="s meta-line">
          <span>{project.name}</span>
          {last !== undefined && <><span className="dotsep">·</span><DeviceMark id={last} devices={devices} small /><span>{devices.find((d) => d.id === last)?.name}</span></>}
          <span className="dotsep">·</span><span className="num">{ago(session.lastAtMs)}</span>
        </div>
      </div>
      <Button small onClick={() => void resume()}>Continue</Button>
    </div>
  )
}

function NeedsYou({ items }: { items: readonly ProjectSession[] }): React.JSX.Element | null {
  const { go } = useShared()
  const diverged = items.filter((i) => i.session.divergentBranches > 0)
  if (diverged.length === 0) return null
  return (
    <>
      <div className="sect" style={{ paddingTop: 20 }}>Needs you<span className="r num">{diverged.length}</span></div>
      {diverged.map(({ project, session }) => (
        <div key={session.key} className="row" style={{ minHeight: 44 }}>
          <Tally state="diverged" />
          <div className="grow">
            <div className="t">{session.title ?? agentName(session.agent)} has {session.divergentBranches + 1} versions</div>
            <div className="s">{project.name} · another device continued the same session. Nothing was overwritten.</div>
          </div>
          <Button small onClick={() => { go({ name: 'project', id: project.id, tab: 'sessions' }) }}>Review</Button>
        </div>
      ))}
    </>
  )
}

function Aside(): React.JSX.Element {
  const { devices, status } = useShared()
  return (
    <aside className="pane-r scroll">
      <div className="sect">Devices</div>
      <div className="rows-b">
        {devices.map((d) => (
          <div key={d.id} className="row flat">
            <DeviceMark id={d.id} devices={devices} />
            <span className="grow t">{d.name}</span>
            <span className="s">{d.thisDevice ? 'this device' : d.connected ? 'connected' : 'not connected'}</span>
          </div>
        ))}
      </div>
      <div className="sect" style={{ paddingTop: 20 }}>Backup location</div>
      <div className="rows-b">
        <div className="row flat"><Ico icon={GitBranch} /><span className="grow mono" style={{ fontSize: 11.5 }}>{status?.storage ?? '—'}</span></div>
      </div>
    </aside>
  )
}

export function HomeScreen(): React.JSX.Element {
  const { mounted, available, status } = useShared()
  const items = useAllSessions(mounted)
  const sync = async (): Promise<void> => {
    await bridge.call('sync.now', {})
  }
  const empty = mounted.length === 0 && available.length === 0
  return (
    <>
      <PageHead
        title="Home"
        sub={new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}
        actions={<>
          <Pill><Tally size={9} /> {status?.lastSyncAtMs == null ? 'Not synced yet' : `Synced ${ago(status.lastSyncAtMs)}`}</Pill>
          <Button kind="q" small onClick={() => void sync()}><Ico icon={RefreshCw} small />Sync now</Button>
        </>}
      />
      <Split id="home-aside" side="right" initial={300} min={240} max={420} className="home-split">
        <div className="scroll rows-b">
          {empty ? <AddProject /> : (
            <>
              <div className="sect">Pick up where you left off<span className="r">From any device</span></div>
              {items.length === 0 && <div className="row flat fg2"><Ico icon={TriangleAlert} small />No sessions yet — start an agent in one of your projects.</div>}
              {items.slice(0, 6).map((i) => <PickRow key={i.session.key} item={i} />)}
              <NeedsYou items={items} />
              <div className="sect" style={{ paddingTop: 20 }}>Projects</div>
              <AddProject compact />
            </>
          )}
        </div>
        <Aside />
      </Split>
    </>
  )
}

