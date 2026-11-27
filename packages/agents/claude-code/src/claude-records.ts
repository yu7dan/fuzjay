import { createRecordConverter, rewriteJsonFields } from '@fuzjay/adapter-kit'
import { PATH_FIELDS } from './claude-layout.js'

export const { toPortable, toNative } = createRecordConverter(PATH_FIELDS)

/** Make records belong to another session: Claude Code stamps `sessionId` on every record. */
export const rebaseRecords = (records: readonly string[], newNativeId: string): readonly string[] =>
  records.map((r) => rewriteJsonFields(r, ['sessionId'], () => newNativeId))
