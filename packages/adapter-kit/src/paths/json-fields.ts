/**
 * Rewrite selected string fields of a JSON record.
 *
 * Selectors are dotted paths where `[]` means "every element of this array", e.g.
 * `message.content[].input.file_path`. Records that are not JSON, or where nothing changes,
 * are returned **unchanged byte for byte**, so untouched records keep their exact identity.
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

function applySelector(node: unknown, steps: readonly string[], visit: Visit): void {
  const [step, ...rest] = steps
  if (step === undefined || typeof node !== 'object' || node === null) return
  const container = node as Record<string, unknown>
  const isEach = step.endsWith('[]')
  const key = isEach ? step.slice(0, -2) : step
  const child = container[key]
  if (isEach) {
    if (Array.isArray(child)) for (const item of child) applySelector(item, rest, visit)
    return
  }
  if (rest.length > 0) applySelector(child, rest, visit)
  else if (typeof child === 'string') container[key] = visit(child)
}
