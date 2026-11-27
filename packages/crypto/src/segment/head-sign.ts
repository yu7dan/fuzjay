import { headSigningPayload, type Head, type SignedHead } from '@fuzjay/protocol'
import { sign, verify } from '../primitives/index.js'

export const signHead = (head: Head, signingSecretKey: Uint8Array): SignedHead => ({
  head,
  signature: sign(signingSecretKey, headSigningPayload(head)),
})

export const verifyHead = (signed: SignedHead, signingPublicKey: Uint8Array): boolean =>
  verify(signingPublicKey, headSigningPayload(signed.head), signed.signature)
