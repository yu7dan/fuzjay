import { Folder } from 'lucide-react'
import { bridge } from '../data/bridge'
import { Button } from './controls'
import { Ico } from './icons'

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): React.JSX.Element {
  return <div className="field"><label>{label}</label>{children}{hint !== undefined && <div className="hint">{hint}</div>}</div>
}

export function FolderField({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element {
  return (
    <div className="input">
      <Ico icon={Folder} />
      <span className={`mono ${value === '' ? 'ph' : ''}`} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{value === '' ? 'Choose a synced folder…' : value}</span>
      <Button small onClick={() => void bridge.pickFolder().then((p) => { if (p !== null) onChange(p) })}>Choose…</Button>
    </div>
  )
}

/** Shared frame for first-run steps (no sidebar): title, lead, body, footer. */
export function SetupFrame({ title, lead, children, foot }: { title: string; lead: string; children: React.ReactNode; foot: React.ReactNode }): React.JSX.Element {
  return (
    <div className="sbody drag" style={{ height: '100%' }}>
      <div className="in" style={{ paddingTop: 56, maxWidth: 560, margin: '0 auto', width: '100%' }}>
        <h1>{title}</h1>
        <div className="lead">{lead}</div>
        {children}
      </div>
      <div className="foot" style={{ maxWidth: 560, margin: '0 auto', width: '100%' }}>{foot}</div>
    </div>
  )
}

