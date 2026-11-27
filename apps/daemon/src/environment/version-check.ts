/** Operators understood by the environment plan; anything else is "unsure". */
type Operator = '>=' | '<=' | '>' | '<' | '^' | '~' | '='

interface WantedVersion {
  readonly operator: Operator
  readonly parts: readonly number[]
}

const WANTED = /^(>=|<=|>|<|\^|~|=)?\s*v?(\d+(?:\.\d+)*)/
const DIGITS = /(\d+(?:\.\d+)*)/

function numericParts(text: string): readonly number[] | null {
  const match = DIGITS.exec(text)
  if (match?.[1] === undefined) return null
  return match[1].split('.').map(Number)
}

function parseWanted(text: string): WantedVersion | null {
  const match = WANTED.exec(text.trim())
  if (match?.[2] === undefined) return null
  return { operator: (match[1] ?? '=') as Operator, parts: match[2].split('.').map(Number) }
}

function compare(left: readonly number[], right: readonly number[]): number {
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    const a = left[i] ?? 0
    const b = right[i] ?? 0
    if (a !== b) return a < b ? -1 : 1
  }
  return 0
}

/** `x`, `x.y` and `x.y.z` all match the same leading parts. */
const hasPrefix = (actual: readonly number[], wanted: readonly number[]): boolean =>
  wanted.every((part, i) => (actual[i] ?? 0) === part)

function isCaret(actual: readonly number[], wanted: readonly number[]): boolean {
  const major = wanted[0] ?? 0
  if ((actual[0] ?? 0) !== major) return false
  if (major !== 0) return compare(actual, wanted) >= 0
  if (wanted.length < 2) return true
  if ((actual[1] ?? 0) !== (wanted[1] ?? 0)) return false
  return compare(actual, wanted) >= 0
}

function isTilde(actual: readonly number[], wanted: readonly number[]): boolean {
  if (wanted.length === 1) return (actual[0] ?? 0) === (wanted[0] ?? 0)
  if ((actual[0] ?? 0) !== (wanted[0] ?? 0)) return false
  if ((actual[1] ?? 0) !== (wanted[1] ?? 0)) return false
  return compare(actual, wanted) >= 0
}

/**
 * Whether `found` satisfies `wanted` (`>=x.y`, `^x`, `~x.y`, `x`, `x.y.z`).
 * `null` means the checker could not tell (for example an `lts/*` alias).
 */
export function isVersionSatisfied(wanted: string, found: string): boolean | null {
  const expected = parseWanted(wanted)
  const actual = numericParts(found)
  if (expected === null || actual === null) return null
  const order = compare(actual, expected.parts)
  if (expected.operator === '>=') return order >= 0
  if (expected.operator === '>') return order > 0
  if (expected.operator === '<=') return order <= 0
  if (expected.operator === '<') return order < 0
  if (expected.operator === '^') return isCaret(actual, expected.parts)
  if (expected.operator === '~') return isTilde(actual, expected.parts)
  return hasPrefix(actual, expected.parts)
}
