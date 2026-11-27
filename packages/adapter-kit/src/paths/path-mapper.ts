import { PATH_ROOT_TOKENS, type PathRoot } from '@fuzjay/protocol'
import type { PathMap } from '@fuzjay/contracts'

/**
 * Converts between this device's native paths and portable paths (`{project}/…`, `{home}/…`).
 * The project root is tried before home, because projects usually live inside home.
 * On Windows, prefixes match case-insensitively and accept either separator.
 */
export interface PathMapper {
  readonly toPortable: (value: string) => string
  readonly toNative: (value: string) => string
}

const ROOT_ORDER: readonly PathRoot[] = ['project', 'home']

export function createPathMapper(paths: PathMap): PathMapper {
  const { os } = paths
  const sep = os === 'win32' ? '\\' : '/'
  const fold = (p: string): string => (os === 'win32' ? p.replace(/\//g, '\\').toLowerCase() : p)
  const roots = ROOT_ORDER.map((root) => ({ root, native: stripTrailing(paths[root], sep) }))

  const toPortable = (value: string): string => {
    const folded = fold(value)
    for (const { root, native } of roots) {
      const prefix = fold(native)
      if (folded === prefix) return PATH_ROOT_TOKENS[root]
      if (folded.startsWith(prefix + sep)) {
        const rest = value.slice(native.length + 1).split(/[\\/]/).join('/')
        return `${PATH_ROOT_TOKENS[root]}/${rest}`
      }
    }
    return value
  }

  const toNative = (value: string): string => {
    for (const { root, native } of roots) {
      const token = PATH_ROOT_TOKENS[root]
      if (value === token) return native
      if (value.startsWith(`${token}/`)) return native + sep + value.slice(token.length + 1).split('/').join(sep)
    }
    return value
  }

  return { toPortable, toNative }
}

function stripTrailing(path: string, sep: string): string {
  return path.length > 1 && path.endsWith(sep) ? path.slice(0, -1) : path
}
