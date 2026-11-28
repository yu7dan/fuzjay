import { useState } from 'react'
import { Lock } from 'lucide-react'
import { bridge } from '../data/bridge'
import { useShared } from '../shell/context'
import { Button } from '../ui/controls'
import { Field, FolderField, SetupFrame } from '../ui/form'
import { Ico } from '../ui/icons'
import { Tally } from '../ui/tally'
import { JoinFlow } from './join-flow'

type Step = 'welcome' | 'create' | 'recovery' | 'join'

function Create({ onDone, back }: { onDone: (code: string) => void; back: () => void }): React.JSX.Element {
  const [folder, setFolder] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [name, setName] = useState('My computer')
  const [error, setError] = useState<string | null>(null)
  const ready = folder !== '' && password.length >= 10 && password === again && name.trim() !== ''
  const create = async (): Promise<void> => {
    const r = await bridge.call('account.create', { storagePath: folder, password, deviceName: name.trim() })
    if (r.ok) onDone(r.value.recoveryCode)
    else setError(r.error.message)
  }
  return (
    <SetupFrame title="Set up Fuzjay" lead="No sign-up. Your account lives on your devices; the backup folder only ever holds encrypted data." foot={<><Button large kind="q" onClick={back}>Back</Button><span className="r"><Button large kind="pri" disabled={!ready} onClick={() => void create()}>Create account</Button></span></>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="Backup folder" hint="A folder your devices share: iCloud Drive, Dropbox, OneDrive, Syncthing…"><FolderField value={folder} onChange={setFolder} /></Field>
        <Field label="Password" hint="At least 10 characters. Unlocks your account on a new device when no other device is around."><input className="input" type="password" value={password} onChange={(e) => { setPassword(e.target.value) }} /></Field>
        <Field label="Confirm password"><input className="input" type="password" value={again} onChange={(e) => { setAgain(e.target.value) }} /></Field>
        <Field label="Name this device"><input className="input" value={name} onChange={(e) => { setName(e.target.value) }} /></Field>
        {error !== null && <div className="c-red" style={{ fontSize: 12.5 }}>{error}</div>}
      </div>
    </SetupFrame>
  )
}

function Recovery({ code, onDone }: { code: string; onDone: () => void }): React.JSX.Element {
  const [saved, setSaved] = useState(false)
  return (
    <SetupFrame title="Save your recovery code" lead="If you forget the password and have no other device, this code is the only way back in. Keep it somewhere outside this computer." foot={<span className="r"><Button large kind="pri" disabled={!saved} onClick={onDone}>Continue</Button></span>}>
      <div className="code-grid num selectable">{code.split(/[\s-]+/).map((g) => <span key={g}>{g}</span>)}</div>
      <label style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 22, fontSize: 12.5 }}>
        <button type="button" className="chk" role="checkbox" aria-checked={saved} onClick={() => { setSaved(!saved) }} />I stored it in my password manager or on paper
      </label>
    </SetupFrame>
  )
}

/** First run: create an account on this device, or join one from another device. */
export function WelcomeScreen(): React.JSX.Element {
  const { refresh } = useShared()
  const [step, setStep] = useState<Step>('welcome')
  const [code, setCode] = useState('')
  if (step === 'create') return <Create back={() => { setStep('welcome') }} onDone={(c) => { setCode(c); setStep('recovery') }} />
  if (step === 'recovery') return <Recovery code={code} onDone={refresh} />
  if (step === 'join') return <JoinFlow back={() => { setStep('welcome') }} onDone={refresh} />
  return (
    <div className="welcome drag" style={{ height: '100%' }}>
      <Tally state="" size={56} />
      <div className="word">Fuzjay</div>
      <div className="tag">Pick up your AI work on any computer.</div>
      <div className="opts">
        <div className="opt" onClick={() => { setStep('create') }}><span className="radio" /><span className="t">Set up Fuzjay on this computer</span><span className="d">This is my first device.</span></div>
        <div className="opt" onClick={() => { setStep('join') }}><span className="radio" /><span className="t">Add this computer to my Fuzjay</span><span className="d">I already use Fuzjay on another device.</span></div>
        <div className="fg3" style={{ marginTop: 18, fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}><Ico icon={Lock} small />No sign-up. Nothing leaves your devices unencrypted.</div>
      </div>
    </div>
  )
}
