import type { Random } from '@fuzjay/contracts'
import { randomBytes } from '@fuzjay/crypto'
import { toHex } from '@fuzjay/protocol'

/** Randomness comes only from libsodium; IDs are 128-bit, rendered as 32 lowercase hex characters. */
export const cryptoRandom: Random = {
  bytes: (length) => randomBytes(length),
  id: () => toHex(randomBytes(16)),
}
