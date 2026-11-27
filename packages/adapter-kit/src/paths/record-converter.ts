import type { PathMap } from '@fuzjay/contracts'
import { rewriteAllStrings, rewriteJsonFields } from './json-fields.js'
import { createPathMapper } from './path-mapper.js'

export interface RecordConverter {
  readonly toPortable: (record: string, paths: PathMap) => string
  readonly toNative: (record: string, paths: PathMap) => string
}

/**
 * The standard record conversion for JSONL agents, in two passes:
 *  1. fields that *are* paths (`pathFields`) get a full conversion, separators included;
 *  2. every other string gets exact root occurrences replaced (paths mentioned in prose).
 * Without pass 2 a device would read another device's paths in its own history and draw wrong
 * conclusions about where files are.
 */
export function createRecordConverter(pathFields: readonly string[]): RecordConverter {
  return {
    toPortable: (record, paths) => {
      const mapper = createPathMapper(paths)
      return rewriteAllStrings(rewriteJsonFields(record, pathFields, mapper.toPortable), mapper.toPortableText)
    },
    toNative: (record, paths) => {
      const mapper = createPathMapper(paths)
      return rewriteAllStrings(rewriteJsonFields(record, pathFields, mapper.toNative), mapper.toNativeText)
    },
  }
}
