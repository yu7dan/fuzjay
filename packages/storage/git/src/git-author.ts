/** Identity used for every commit, independent of the machine's git configuration. */
export interface GitAuthor {
  readonly name: string
  readonly email: string
}

export const DEFAULT_GIT_AUTHOR: GitAuthor = { name: 'Fuzjay', email: 'fuzjay@localhost' }

/**
 * `-c` overrides for one command: the fixed identity plus disabled signing, so a commit never
 * waits for a passphrase on a machine that signs by default.
 */
export function authorConfigArgs(author: GitAuthor): string[] {
  return [
    '-c',
    `user.name=${author.name}`,
    '-c',
    `user.email=${author.email}`,
    '-c',
    'commit.gpgsign=false',
  ]
}
