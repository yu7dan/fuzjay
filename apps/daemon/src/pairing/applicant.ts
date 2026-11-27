import type { PairApplicant } from '@fuzjay/contracts'
import { deviceIdFor, pairingSas, sign, type DeviceKeys } from '@fuzjay/crypto'
import { decodePairCode, prepareApplicant, type PairCode } from '@fuzjay/engine'
import type { OsKind } from '@fuzjay/protocol'
import { createIrohTransport, generateEndpointSecret } from '@fuzjay/transport-iroh'

/** A device getting ready to join through a pairing code. */
export interface Applicant {
  readonly code: PairCode
  readonly keys: DeviceKeys
  readonly applicant: PairApplicant
  readonly sas: string
  readonly transport: ReturnType<typeof createIrohTransport>
}

/** Decode the code, create this device's keys and a temporary endpoint, and compute the digits. */
export async function startApplicant(input: { readonly code: string; readonly deviceName: string; readonly os: OsKind }): Promise<Applicant | string> {
  const code = decodePairCode(input.code)
  if (code === null) return 'This is not a valid pairing code.'
  if (code.expiresAtMs < Date.now()) return 'This pairing code has expired. Create a new one on your other device.'
  const { keys, applicant } = prepareApplicant(input.deviceName, input.os)
  const transport = createIrohTransport({
    auth: { device: deviceIdFor(keys.signing.publicKey), sign: (m) => sign(keys.signing.secretKey, m), verify: () => Promise.resolve(false) },
    secretKey: generateEndpointSecret(),
  })
  await transport.start({ serve: { list: () => Promise.resolve([]), get: () => Promise.resolve(null) }, onNotice: () => undefined })
  return { code, keys, applicant, transport, sas: pairingSas(code.token, code.address.endpoint, transport.endpoint()) }
}
