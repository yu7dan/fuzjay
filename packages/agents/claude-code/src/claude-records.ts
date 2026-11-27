import { createPathMapper, rewriteJsonFields } from '@fuzjay/adapter-kit'
import type { PathMap } from '@fuzjay/contracts'
import { PATH_FIELDS } from './claude-layout.js'

export const toPortable = (record: string, paths: PathMap): string =>
  rewriteJsonFields(record, PATH_FIELDS, createPathMapper(paths).toPortable)

export const toNative = (record: string, paths: PathMap): string =>
  rewriteJsonFields(record, PATH_FIELDS, createPathMapper(paths).toNative)

/** Make records belong to another session: Claude Code stamps `sessionId` on every record. */
export const rebaseRecords = (records: readonly string[], newNativeId: string): readonly string[] =>
  records.map((r) => rewriteJsonFields(r, ['sessionId'], () => newNativeId))
