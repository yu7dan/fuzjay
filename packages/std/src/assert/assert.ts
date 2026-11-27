/**
 * Assertions are for programmer bugs only: states that should never happen.
 * Expected failures should use `Result` instead.
 */
export class InvariantError extends Error {
  override readonly name = 'InvariantError'
}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvariantError(message)
}

/** For exhaustiveness checks: reaching this point means a branch was missed. */
export function unreachable(value: never): never {
  throw new InvariantError(`unreachable: ${JSON.stringify(value)}`)
}
