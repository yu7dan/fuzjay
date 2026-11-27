/**
 * Rewrite selected string fields of a JSON record.
 *
 * Selectors are dotted paths where `[]` means "every element of this array", e.g.
 * `message.content[].input.file_path` or `payload.roots[]` for an array of strings. Records that
 * are not JSON, or where nothing changes, are returned **unchanged byte for byte**, so untouched
 * records keep their exact identity.
 */
export function rewriteJsonFields(
  record: string,
  selectors: readonly string[],
  rewrite: (value: string) => string,
): string {
  let root: unknown
  try {
    root = JSON.parse(record)
  } catch {
    return record
  }
  const state = { changed: false }
  const visit = (value: string): string => {
    const next = rewrite(value)
    if (next !== value) state.changed = true
    return next
  }
  for (const selector of selectors) applySelector(root, selector.split('.'), visit)
  return state.changed ? JSON.stringify(root) : record
}

type Visit = (value: string) => string

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function applySelector(node: unknown, steps: readonly string[], visit: Visit): void {
  const [step, ...rest] = steps
  if (step === undefined || !isRecord(node)) return
  const isEach = step.endsWith('[]')
  const key = isEach ? step.slice(0, -2) : step
  const child = node[key]
  if (isEach) applyEach(child, rest, visit)
  else if (rest.length > 0) applySelector(child, rest, visit)
  else if (typeof child === 'string') node[key] = visit(child)
}

function applyEach(child: unknown, rest: readonly string[], visit: Visit): void {
  if (!Array.isArray(child)) return
  const items: unknown[] = child
  for (let index = 0; index < items.length; index++) {
    const item = items[index]
    if (rest.length === 0 && typeof item === 'string') items[index] = visit(item)
    else applySelector(item, rest, visit)
  }
}

/**
 * Rewrite every string value (not keys) anywhere in a JSON record. Like `rewriteJsonFields`,
 * records that are not JSON or that do not change are returned byte for byte.
 */
export function rewriteAllStrings(record: string, rewrite: (value: string) => string): string {
  let root: unknown
  try {
    root = JSON.parse(record)
  } catch {
    return record
  }
  const state = { changed: false }
  const next = walkStrings(root, (value) => {
    const out = rewrite(value)
    if (out !== value) state.changed = true
    return out
  })
  return state.changed ? JSON.stringify(next) : record
}

function walkStrings(node: unknown, visit: Visit): unknown {
  if (typeof node === 'string') return visit(node)
  if (Array.isArray(node)) return node.map((item: unknown) => walkStrings(item, visit))
  if (!isRecord(node)) return node
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node)) out[key] = walkStrings(value, visit)
  return out
}
