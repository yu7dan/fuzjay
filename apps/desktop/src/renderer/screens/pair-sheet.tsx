import { useEffect, useState } from 'react'
import type { PairRequestInfo } from '@fuzjay/api/methods'
import { Copy } from 'lucide-react'
import { bridge } from '../data/bridge'
import { useShared } from '../shell/context'
import { Button } from '../ui/controls'
import { Ico } from '../ui/icons'
import { Tally } from '../ui/tally'
import { useToast } from '../ui/toast'

/** The two halves of the verification number: this device shows the left, the new device the right. */
export function Halves({ sas, left, right }: { sas: string; left: string; right: string }): React.JSX.Element {
  return (
    <div className="halves">
      <div className="half l"><span className="dn">{left}</span><span className="dg num">{sas.slice(0, 3)}</span></div>
      <div className="half r"><span className="dn">{right}</span><span className="dg num">{sas.slice(3)}</span></div>
    </div>
  )
}

/** Offer a code, then wait (long-polling) until a new device uses it. */
function useIncomingRequest(onError: (m: string) => void): { code: string | null; request: PairRequestInfo | null } {
  const [code, setCode] = useState<string | null>(null)
  const [request, setRequest] = useState<PairRequestInfo | null>(null)
  useEffect(() => {
    const session = { live: true }
    const live = (): boolean => session.live
    void (async () => {
      const offer = await bridge.call('pair.offer', {})
      if (!offer.ok) {
        onError(offer.error.message)
        return
      }
      setCode(offer.value.code)
      while (live()) {
        const next = await bridge.call('pair.next', { timeoutMs: 20_000 })
        if (next.ok && next.value !== null) {
          if (live()) setRequest(next.value)
          return
        }
      }
    })()
    return () => {
      session.live = false
    }
  }, [onError])
  return { code, request }
}

function Waiting({ code }: { code: string | null }): React.JSX.Element {
  const toast = useToast()
  const copy = (): void => {
    if (code !== null) void navigator.clipboard.writeText(code).then(() => { toast('Code copied') })
  }
  return (
    <div className="b">
      <h3>Add a device</h3>
      <div className="lead">On the new computer, install Fuzjay and choose <b style={{ fontWeight: 500 }}>Add this computer</b>, then paste this code. Single use, 10 minutes.</div>
      <div className="input" style={{ height: 'auto', padding: '8px 10px' }}><span className="mono selectable" style={{ wordBreak: 'break-all' }}>{code ?? 'Creating a code…'}</span></div>
      <div style={{ marginTop: 10 }}><Button small disabled={code === null} onClick={copy}><Ico icon={Copy} small />Copy code</Button></div>
    </div>
  )
}

/** Approving side of pairing: offer a code, wait for a device, compare numbers, approve. */
export function PairSheet({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { refresh } = useShared()
  const toast = useToast()
  const { code, request } = useIncomingRequest(toast)
  const decide = async (accept: boolean): Promise<void> => {
    if (request === null) return
    const r = await bridge.call('pair.decide', { requestId: request.requestId, accept })
    if (!r.ok) toast(r.error.message)
    else if (accept) toast(`${request.deviceName} was added`)
    refresh()
    onClose()
  }
  return (
    <div className="scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet w520">
        {request === null ? <Waiting code={code} /> : (
          <div className="b">
            <h3>Approve {request.deviceName}?</h3>
            <div className="lead">Only if {request.deviceName} shows the same numbers.</div>
            <Halves sas={request.sas} left="This device" right={request.deviceName} />
          </div>
        )}
        <div className="f">
          {request === null ? <><Tally state="syncing" /><span className="fg2">Waiting for the new device…</span></> : <span className="fg3" style={{ fontSize: 11.5 }}>Gives {request.deviceName} your account key</span>}
          <span className="r">
            {request === null ? <Button small onClick={onClose}>Cancel</Button> : <><Button small onClick={() => void decide(false)}>Deny</Button><Button kind="pri" small onClick={() => void decide(true)}>Approve</Button></>}
          </span>
        </div>
      </div>
    </div>
  )
}
