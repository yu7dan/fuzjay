import type { DeviceId, ProjectId } from '@fuzjay/protocol'
import type { Disposable } from '../platform/index.js'

/**
 * How to reach a device directly. Published (encrypted) in the durable storage as the device's
 * presence record, so peers can find each other without any third-party discovery service.
 */
export interface PeerAddress {
  /** The transport's own identifier for the endpoint (for iroh: the endpoint public key). */
  readonly endpoint: string
  readonly relay: string | null
  readonly direct: readonly string[]
}

/**
 * What one device serves to another: read-only access to **its own** published files
 * (`projects/<p>/logs/<self>/…`) and a nudge when it published something new. Everything served
 * is already signed and encrypted, so a peer is verified exactly like the durable storage.
 */
export interface PeerService {
  list(prefix: string): Promise<readonly string[]>
  get(key: string): Promise<Uint8Array | null>
}

export interface PeerNotice {
  readonly from: DeviceId
  readonly project: ProjectId
  readonly lastSeq: number
}

export interface PeerConnection extends PeerService, Disposable {
  readonly device: DeviceId
  notify(notice: PeerNotice): Promise<void>
}

/**
 * Device-level authentication for a transport. Transports prove *which endpoint* they talk to;
 * this proves *which account device* is behind it (signatures bind both endpoint IDs).
 */
export interface TransportAuth {
  readonly device: DeviceId
  sign(message: Uint8Array): Uint8Array
  /** True when `device` is an active account device and `signature` is its signature over `message`. */
  verify(device: DeviceId, message: Uint8Array, signature: Uint8Array): Promise<boolean>
}

/** A device that is not in the account yet, asking to join through a pairing code. */
export interface PairApplicant {
  readonly name: string
  readonly os: string
  /** Ed25519 public key, base64url. */
  readonly signingKey: string
  /** X25519 public key, base64url. */
  readonly boxKey: string
}

export interface PairRequest {
  /** The one-time token from the pairing code. */
  readonly token: string
  readonly applicant: PairApplicant
  /** Transport endpoints of the approving and applying device (for the verification digits). */
  readonly approverEndpoint: string
  readonly applicantEndpoint: string
}

/** The account root key, sealed to the applicant's box key (base64url). */
export interface PairGrant {
  readonly sealedRootKey: string
}

export interface TransportHandlers {
  /** Serve this device's files to an authenticated peer. */
  readonly serve: PeerService
  readonly onNotice: (notice: PeerNotice) => void
  /** Decide on a pairing request; `null` refuses. Unauthenticated by design: the token and the human check the request. */
  readonly onPair?: (request: PairRequest) => Promise<PairGrant | null>
}

/**
 * The fast path between online devices (design: durable storage stays the source of truth).
 * Implementations authenticate both ends with the account's device keys before serving anything.
 */
export interface Transport {
  readonly id: string
  start(handlers: TransportHandlers): Promise<PeerAddress>
  connect(device: DeviceId, address: PeerAddress): Promise<PeerConnection | null>
  /** Ask a device of the account to let this (new) device in. Resolves when it decides. */
  pair(address: PeerAddress, token: string, applicant: PairApplicant): Promise<PairGrant | null>
  /** This transport's own endpoint identity (after `start`). */
  endpoint(): string
  stop(): Promise<void>
}
