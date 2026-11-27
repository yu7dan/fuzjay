import { PATH_ROOT_TOKENS, type PathRoot } from '@fuzjay/protocol'
import type { PathMap } from '@fuzjay/contracts'

/**
 * Converts between this device's native paths and portable paths (`{project}/…`, `{home}/…`).
 * The project root is tried before home, because projects usually live inside home.
 * On Windows, prefixes match case-insensitively and accept either separator.
 */
export interface PathMapper {
  /** A whole value that is a path: the root prefix becomes a token, separators become `/`. */
  readonly toPortable: (value: string) => string
  readonly toNative: (value: string) => string
  /**
   * Free text that may mention paths (messages, tool output): only exact occurrences of a root,
   * followed by a path boundary, are replaced. `/x/demo` matches `/x/demo/a`, `/x/demo.` and
   * `"/x/demo"`, never `/x/demo2` or `/x/demo.txt`.
   */
  readonly toPortableText: (text: string) => string
  readonly toNativeText: (text: string) => string
}

/** What may follow a path inside prose: end, a separator, whitespace, quotes, closing brackets, punctuation. */
const BOUNDARY = String.raw`(?=$|[\\/\s"'\x60,;:)\]}>!?]|\.(?![\w-]))`
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

  const flags = os === 'win32' ? 'gi' : 'g'
  const textRules = (from: (r: (typeof roots)[number]) => string, to: (r: (typeof roots)[number]) => string) =>
    roots.map((r) => ({ pattern: new RegExp(escapeRegExp(from(r)) + BOUNDARY, flags), replacement: to(r) }))
  const portableRules = textRules((r) => r.native, (r) => PATH_ROOT_TOKENS[r.root])
  const nativeRules = textRules((r) => PATH_ROOT_TOKENS[r.root], (r) => r.native)
  const apply = (rules: typeof portableRules) => (text: string): string =>
    rules.reduce((t, rule) => t.replace(rule.pattern, () => rule.replacement), text)

  return { toPortable, toNative, toPortableText: apply(portableRules), toNativeText: apply(nativeRules) }
}

function stripTrailing(path: string, sep: string): string {
  return path.length > 1 && path.endsWith(sep) ? path.slice(0, -1) : path
}
