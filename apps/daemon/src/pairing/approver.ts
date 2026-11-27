import type { PairGrant, PairRequest } from '@fuzjay/contracts'
import { pairingSas, randomBytes } from '@fuzjay/crypto'
import { grantApplicant, type EnginePorts, type UnlockedDevice } from '@fuzjay/engine'
import { toHex } from '@fuzjay/protocol'
import type { PairRequestInfo } from '@fuzjay/api'

const OFFER_TTL_MS = 10 * 60_000
const DECISION_TIMEOUT_MS = 5 * 60_000

interface Pending {
  readonly info: PairRequestInfo
  readonly decide: (accept: boolean) => void
}

/**
 * The approving side of pairing. A token works once and expires; every request waits for a human
 * decision, made after comparing the verification digits on both screens.
 */
export class PairingApprover {
  private readonly offers = new Map<string, number>()
  private readonly pending = new Map<string, Pending>()
  private readonly waiters: ((info: PairRequestInfo) => void)[] = []

  constructor(
    private readonly ports: EnginePorts,
    private readonly unlocked: UnlockedDevice,
  ) {}

  createOffer(): { readonly token: string; readonly expiresAtMs: number } {
    const token = toHex(randomBytes(16)) // 128 bits, single use, 10 minutes
    const expiresAtMs = this.ports.clock.nowMs() + OFFER_TTL_MS
    this.offers.set(token, expiresAtMs)
    return { token, expiresAtMs }
  }

  /** Transport callback for an incoming pairing request. */
  async handle(request: PairRequest): Promise<PairGrant | null> {
    const expires = this.offers.get(request.token)
    this.offers.delete(request.token) // one use, whatever happens next
    if (expires === undefined || expires < this.ports.clock.nowMs()) return null
    const requestId = toHex(randomBytes(8))
    const info: PairRequestInfo = {
      requestId,
      sas: pairingSas(request.token, request.approverEndpoint, request.applicantEndpoint),
      deviceName: request.applicant.name,
      os: request.applicant.os,
    }
    const accepted = await new Promise<boolean>((resolve) => {
      this.pending.set(requestId, { info, decide: resolve })
      setTimeout(() => { resolve(false); }, DECISION_TIMEOUT_MS)
      this.waiters.splice(0).forEach((wake) => { wake(info); })
    })
    this.pending.delete(requestId)
    return accepted ? grantApplicant(this.ports, this.unlocked, request.applicant) : null
  }

  /** The next request waiting for a decision, or `null` after `timeoutMs`. */
  next(timeoutMs: number): Promise<PairRequestInfo | null> {
    const waiting = [...this.pending.values()][0]
    if (waiting !== undefined) return Promise.resolve(waiting.info)
    return new Promise((resolve) => {
      this.waiters.push(resolve)
      setTimeout(() => { resolve(null); }, timeoutMs)
    })
  }

  decide(requestId: string, accept: boolean): boolean {
    const pending = this.pending.get(requestId)
    pending?.decide(accept)
    return pending !== undefined
  }
}
