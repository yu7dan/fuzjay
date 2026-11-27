import { canonicalJson, type Json } from '../encoding/index.js'

/**
 * The text a session record is identified by. JSON records are canonicalised (key order and
 * whitespace do not matter, so every device and every serializer agrees); other text is used
 * as-is. Record IDs hash this together with the parent record ID (see `@fuzjay/crypto`
 * `recordId`), like Git commits: identical lines at different positions get different IDs.
 */
export function canonicalRecord(record: string): string {
  try {
    return canonicalJson(JSON.parse(record) as Json)
  } catch {
    return record
  }
}
