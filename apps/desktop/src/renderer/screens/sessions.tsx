import { useState } from 'react'
import type { MountedProjectInfo, SessionInfo } from '@fuzjay/api/methods'
import { History } from 'lucide-react'
import { bridge } from '../data/bridge'
import { ago, agentName, dayBucket, shortId } from '../data/format'
import { useApi } from '../data/use-api'
import { useShared } from '../shell/context'
import { Banner, Button } from '../ui/controls'
import { AgentMark, DeviceMark, Ico } from '../ui/icons'
import { Split } from '../ui/split'
import { Tally } from '../ui/tally'
import { useToast } from '../ui/toast'

const titleOf = (s: SessionInfo): string => s.title ?? `${agentName(s.agent)} · ${shortId(s.nativeId)}`

function Row({ s, selected, onPick }: { s: SessionInfo; selected: boolean; onPick: () => void }): React.JSX.Element {
  const { devices } = useShared()
  return (
    <div className={`srow ${selected ? 'sel' : ''}`} onClick={onPick}>
      <AgentMark agent={s.agent} />
      <span className="tt">{titleOf(s)}</span>
      <span className="tm num">{ago(s.lastAtMs)}</span>
      <span className="meta">
        <span className="trailm">{s.devices.map((d) => <DeviceMark key={d} id={d} devices={devices} small />)}</span>
        <span className="num">{s.turns} {s.turns === 1 ? 'turn' : 'turns'}</span>
        {s.divergentBranches > 0 && <span className="state div"><Tally state="diverged" size={8} />{s.divergentBranches + 1} branches</span>}
        {s.file === null && s.divergentBranches === 0 && <span className="state">Elsewhere</span>}
      </span>
    </div>
  )
}

function Detail({ project, s }: { project: MountedProjectInfo; s: SessionInfo }): React.JSX.Element {
  const { devices } = useShared()
  const toast = useToast()
  const resume = async (): Promise<void> => {
    const r = await bridge.resume(project.id, s.key)
    toast(r.ok ? 'Opened in Terminal' : r.error.message)
  }
  const lastDevice = devices.find((d) => d.id === s.devices.at(-1))
  return (
    <section style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="dh">
        <div className="r1"><AgentMark agent={s.agent} /><h3>{titleOf(s)}</h3></div>
        <div className="facts">
          <span><b className="num">{s.turns}</b> turns</span>
          <span><b className="num">{s.records}</b> records</span>
          <span><b>{s.devices.length}</b> {s.devices.length === 1 ? 'device' : 'devices'}</span>
          <span className="mono fg3 selectable">{shortId(s.nativeId)}</span>
        </div>
      </div>
      <div className="legend">
        {s.devices.map((d) => <span key={d} className="i"><DeviceMark id={d} devices={devices} small />{devices.find((x) => x.id === d)?.name ?? shortId(d)}</span>)}
      </div>
      <div className="scroll pad">
        {s.divergentBranches > 0 && (
          <Banner tone="violet" icon={<Tally state="diverged" />}>
            <b>This session continued on more than one device.</b> Both versions are kept; this device keeps its own until you choose.
          </Banner>
        )}
        <div className="fg3" style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11.5, marginTop: 14 }}>
          <Ico icon={History} small />The turn-by-turn tree arrives with live sync in the next build.
        </div>
      </div>
      <div className="actbar">
        <span className="what">{lastDevice !== undefined && <DeviceMark id={lastDevice.id} devices={devices} small />}<b>Last turn</b> · {lastDevice?.name ?? 'unknown device'} · <span className="num">{ago(s.lastAtMs)}</span></span>
        <span className="acts">
          <Button kind="pri" small disabled={s.file === null && s.records === 0} onClick={() => void resume()}>Continue on this device</Button>
        </span>
      </div>
    </section>
  )
}

export function SessionsTab({ project }: { project: MountedProjectInfo }): React.JSX.Element {
  const sessions = useApi('sessions.list', { projectId: project.id }, 5000)
  const list = [...(sessions.data ?? [])].sort((a, b) => (b.lastAtMs ?? 0) - (a.lastAtMs ?? 0))
  const [picked, setPicked] = useState<string | null>(null)
  const selected = list.find((s) => s.key === picked) ?? list[0]
  if (sessions.data !== undefined && list.length === 0) {
    return <div className="empty"><h3>No sessions yet</h3><p>Start Claude Code or Codex inside {project.root}; sessions show up here and on your other devices.</p></div>
  }
  let lastBucket = ''
  return (
    <Split id="sessions-list" side="left" initial={330} min={240} max={480} className="sess-split">
      <section className="slist" style={{ display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--line)', minHeight: 0 }}>
        <div className="scroll">
          {list.map((s) => {
            const bucket = dayBucket(s.lastAtMs)
            const head = bucket === lastBucket ? null : <div className="day">{bucket}</div>
            lastBucket = bucket
            return <div key={s.key}>{head}<Row s={s} selected={s.key === selected?.key} onPick={() => { setPicked(s.key) }} /></div>
          })}
        </div>
      </section>
      {selected === undefined ? <div /> : <Detail project={project} s={selected} />}
    </Split>
  )
}
