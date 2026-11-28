import { Check, RefreshCw, TriangleAlert } from 'lucide-react'
import { useApi } from '../data/use-api'
import { Button } from '../ui/controls'
import { Ico } from '../ui/icons'

/** What the project needs from this device, read from its manifests (read-only for now). */
export function EnvironmentTab({ projectId }: { projectId: string }): React.JSX.Element {
  const plan = useApi('project.environment', { projectId })
  const rows = plan.data?.requirements ?? []
  return (
    <div className="scroll">
      <div className="pad" style={{ paddingBottom: 6, display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="fg2" style={{ fontSize: 12.5 }}>What this project needs to run on this device.</span>
        <span style={{ marginLeft: 'auto' }}><Button kind="q" small onClick={plan.refresh}><Ico icon={RefreshCw} small />Re-check</Button></span>
      </div>
      <table className="tbl mx">
        <thead><tr><th>Requirement</th><th className="src">Source</th><th>This device</th><th>Install</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.name}:${r.source}`}>
              <td>{r.name}{r.wanted !== null && <span className="fg3"> {r.wanted}</span>}</td>
              <td className="src fg2 mono">{r.source}</td>
              <td>{r.ok ? <span className="ver ok"><Ico icon={Check} small />{r.found}</span> : <span className="ver warn"><Ico icon={TriangleAlert} small />{r.found ?? 'not found'}</span>}</td>
              <td className="mono fg2 selectable">{r.ok ? '' : (r.install ?? '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.data !== undefined && rows.length === 0 && <div className="pad fg2">Nothing to check: no runtime versions are declared in this project.</div>}
    </div>
  )
}
