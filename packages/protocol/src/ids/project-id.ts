import type { Brand } from '@fuzjay/std'
import { opaqueIdParser } from './opaque-id.js'

/** Project ID: random, assigned once when a project is first added; identical on every device. */
export type ProjectId = Brand<string, 'ProjectId'>

export const parseProjectId = opaqueIdParser<'ProjectId', 'FJ-PROTO-002'>('FJ-PROTO-002')
