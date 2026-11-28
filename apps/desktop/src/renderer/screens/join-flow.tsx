import { useState } from 'react'
import { bridge } from '../data/bridge'
import { Button } from '../ui/controls'
import { Tally } from '../ui/tally'
import { Halves } from './pair-sheet'
import { Field, FolderField, SetupFrame } from '../ui/form'

type Method = 'code' | 'password'

function AwaitApproval({ sas, cancel }: { sas: string; cancel: () => void }): React.JSX.Element {
  return (
    <SetupFrame title="Do the numbers match?" lead="Your other device now shows the same two halves. If the numbers match, approve there." foot={<span className="r"><Button large kind="q" onClick={cancel}>Cancel</Button></span>}>
      <Halves sas={sas} left="Other device" right="This computer" />
      <div className="row flat" style={{ padding: 0 }}><Tally state="syncing" /><span className="grow">Waiting for approval…</span></div>
    </SetupFrame>
  )
}

/** Join an existing account: with a pairing code from another device, or with the password. */
export function JoinFlow({ back, onDone }: { back: () => void; onDone: () => void }): React.JSX.Element {
  const [method, setMethod] = useState<Method>('code')
  const [folder, setFolder] = useState('')
  const [secret, setSecret] = useState('')
  const [name, setName] = useState('My computer')
  const [sas, setSas] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ready = folder !== '' && secret.trim() !== '' && name.trim() !== ''

  const join = async (): Promise<void> => {
    setError(null)
    if (method === 'password') {
      const r = await bridge.call('account.join', { storagePath: folder, deviceName: name.trim(), password: secret })
      if (r.ok) onDone()
      else setError(r.error.message)
      return
    }
    const prepared = await bridge.call('pair.prepare', { storagePath: folder, code: secret.trim(), deviceName: name.trim() })
    if (!prepared.ok) {
      setError(prepared.error.message)
      return
    }
    setSas(prepared.value.sas)
    const finished = await bridge.call('pair.finish', {})
    if (finished.ok) onDone()
    else setError(finished.error.message)
  }

  if (sas !== null && error === null) return <AwaitApproval sas={sas} cancel={() => { setSas(null) }} />
  return (
    <SetupFrame title="Add this computer" lead="Approve it from a device you already use, or unlock with your password when no other device is around." foot={<><Button large kind="q" onClick={back}>Back</Button><span className="r"><Button large kind="pri" disabled={!ready} onClick={() => void join()}>{method === 'code' ? 'Connect' : 'Unlock'}</Button></span></>}>
      <div className="opt-row" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <span className="seg">
          <button type="button" aria-pressed={method === 'code'} onClick={() => { setMethod('code') }}>Pairing code</button>
          <button type="button" aria-pressed={method === 'password'} onClick={() => { setMethod('password') }}>Password</button>
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="Backup folder" hint="The same shared folder your other devices use."><FolderField value={folder} onChange={setFolder} /></Field>
        {method === 'code'
          ? <Field label="Pairing code" hint="On the other device: Settings › Devices › Add device."><input className="input mono" value={secret} onChange={(e) => { setSecret(e.target.value) }} placeholder="fzj1.…" /></Field>
          : <Field label="Password"><input className="input" type="password" value={secret} onChange={(e) => { setSecret(e.target.value) }} /></Field>}
        <Field label="Name this device"><input className="input" value={name} onChange={(e) => { setName(e.target.value) }} /></Field>
        {error !== null && <div className="c-red" style={{ fontSize: 12.5 }}>{error}</div>}
      </div>
    </SetupFrame>
  )
}
