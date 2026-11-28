import { useState } from 'react'
import { Folder, FolderPlus } from 'lucide-react'
import { bridge } from '../data/bridge'
import { useShared } from '../shell/context'
import { Button } from '../ui/controls'
import { Ico } from '../ui/icons'
import { useToast } from '../ui/toast'

const baseName = (path: string): string => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

/** Add a folder as a project; also lists projects that live on other devices, ready to bring here. */
export function AddProject({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const { available, refresh, go } = useShared()
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const add = async (): Promise<void> => {
    const root = await bridge.pickFolder()
    if (root === null) return
    setBusy(true)
    const r = await bridge.call('projects.add', { root, name: baseName(root) })
    setBusy(false)
    if (!r.ok) { toast(r.error.message); return; }
    refresh()
    go({ name: 'project', id: r.value.id, tab: 'sessions' })
  }
  const mount = async (id: string): Promise<void> => {
    const root = await bridge.pickFolder()
    if (root === null) return
    const r = await bridge.call('projects.mount', { id, root })
    if (!r.ok) { toast(r.error.message); return; }
    refresh()
    go({ name: 'project', id, tab: 'sessions' })
  }

  return (
    <div className={compact ? '' : 'pad'} style={compact ? undefined : { paddingTop: 22 }}>
      {!compact && <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>Add your first project</h3>}
      {!compact && <p className="fg2" style={{ margin: '0 0 14px', fontSize: 12.5 }}>Pick a folder you work on with agents. Its sessions, agent memory and uncommitted work travel with it.</p>}
      {available.map((p) => (
        <div key={p.id} className="row">
          <Ico icon={Folder} className="dash" />
          <span className="grow"><span className="t">{p.name}</span> <span className="s">on another device</span></span>
          <Button small onClick={() => void mount(p.id)}>Bring here…</Button>
        </div>
      ))}
      <div className="row" style={{ cursor: 'pointer' }} onClick={() => void add()}>
        <Ico icon={FolderPlus} />
        <span className="grow fg2">{busy ? 'Adding…' : 'Add a folder…'}</span>
      </div>
    </div>
  )
}
