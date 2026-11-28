import { useEffect, useRef } from 'react'
import type { MountedProjectInfo } from '@fuzjay/api/methods'
import { bridge } from '../data/bridge'
import { ago, agentName } from '../data/format'
import { useAllSessions } from '../data/use-sessions'
import { Button } from '../ui/controls'
import { AgentMark, DeviceMark } from '../ui/icons'
import { Tally } from '../ui/tally'
import { ToastHost, useToast } from '../ui/toast'
import { SharedProvider, useShared } from './context'

function Projects({ mounted }: { mounted: readonly MountedProjectInfo[] }): React.JSX.Element {
  const { devices, available } = useShared()
  const sessions = useAllSessions(mounted, 8000)
  const toast = useToast()
  return (
    <div className="psec">
      <div className="psec-t"><span>Projects</span><span className="num">{mounted.length + available.length}</span></div>
      {mounted.map((p, i) => {
        const latest = sessions.find((s) => s.project.id === p.id)?.session
        const last = latest?.devices.at(-1)
        const resume = async (): Promise<void> => {
          if (latest === undefined) return
          const r = await bridge.resume(p.id, latest.key)
          if (!r.ok) toast(r.error.message)
        }
        return (
          <div key={p.id} className={`prow ${i === 0 ? 'top' : ''}`} onClick={() => { bridge.openMain(`project/${encodeURIComponent(p.id)}/sessions`) }}>
            <Tally size={10} />
            <span className="n">{p.name}</span>
            {latest !== undefined && <button type="button" className={`btn sm go ${i === 0 ? 'pri' : ''}`} onClick={(e) => { e.stopPropagation(); void resume() }}>Continue</button>}
            <span className="m" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              {latest === undefined ? 'No sessions yet' : <>{last !== undefined && <DeviceMark id={last} devices={devices} small />}{latest.title ?? agentName(latest.agent)} · {ago(latest.lastAtMs)}</>}
            </span>
          </div>
        )
      })}
      {available.map((p) => (
        <div key={p.id} className="prow" onClick={() => { bridge.openMain(`project/${encodeURIComponent(p.id)}/sessions`) }}>
          <Tally state="off" size={10} /><span className="n">{p.name}</span><span className="m">On another device</span>
        </div>
      ))}
      {mounted.length + available.length === 0 && <div className="prow" onClick={() => { bridge.openMain('home') }}><span /><span className="n fg2">Add a project…</span></div>}
    </div>
  )
}

/** The popover window is as tall as its content. */
function useFitHeight(): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el === null) return
    // Content can outgrow the current window (it is clipped), so measure what it wants, not what it got.
    const fit = (): void => { bridge.fitHeight(el.scrollHeight) }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    const mutations = new MutationObserver(fit)
    mutations.observe(el, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      mutations.disconnect()
    }
  }, [])
  return ref
}

function Popover(): React.JSX.Element {
  const { connected, status, devices, mounted } = useShared()
  const sessions = useAllSessions(mounted, 8000)
  const ref = useFitHeight()
  return (
    <div className="pop" ref={ref}>
      <div className="pop-h">
        <span className="word">Fuzjay</span>
        <span className="st">{connected ? <><Tally size={11} />{status?.lastSyncAtMs == null ? 'Ready' : `Synced ${ago(status.lastSyncAtMs)}`}</> : <><Tally state="off" size={11} />Not running</>}</span>
      </div>
      {connected && status?.device !== null && <Projects mounted={mounted} />}
      {devices.length > 0 && (
        <div className="psec">
          <div className="psec-t"><span>Devices</span></div>
          <div className="devs">{devices.map((d) => <span key={d.id} className="pill"><DeviceMark id={d.id} devices={devices} /><b>{d.name}</b>{d.thisDevice ? ' this' : d.connected ? ' direct' : ''}</span>)}</div>
        </div>
      )}
      {sessions.length > 0 && (
        <div className="psec">
          <div className="psec-t"><span>Recent</span></div>
          {sessions.slice(0, 4).map(({ session }) => (
            <div key={session.key} className="arow">
              <AgentMark agent={session.agent} />
              <span className="w">{session.title ?? agentName(session.agent)}</span>
              {session.devices.at(-1) !== undefined && <DeviceMark id={session.devices.at(-1) ?? ''} devices={devices} small />}
              <span className="t num">{ago(session.lastAtMs)}</span>
            </div>
          ))}
        </div>
      )}
      <div className="pop-f">
        <Button kind="q" small onClick={() => { bridge.openMain() }}>Open Fuzjay</Button>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 2 }}>
          <Button kind="q" small onClick={() => { bridge.openMain('settings/general') }}>Settings</Button>
          <Button kind="q" small onClick={() => { bridge.quit() }}>Quit</Button>
        </span>
      </div>
    </div>
  )
}

export function PopoverWindow(): React.JSX.Element {
  return (
    <SharedProvider go={(r) => { bridge.openMain(r.name) }}>
      <Popover />
      <ToastHost />
    </SharedProvider>
  )
}
