import type { SessionRef } from '@fuzjay/protocol'
import type { AgentInstall, ResumeCommand } from '@fuzjay/contracts'

/** `codex resume <id>` in the session's directory. */
export const resumeCommand = (install: AgentInstall, ref: SessionRef, cwd: string): ResumeCommand => ({
  program: 'codex',
  args: ['resume', ref.nativeId],
  cwd,
  env: install.launchEnv,
})

/** Codex keeps temporary data inside `CODEX_HOME/tmp`, so nothing outside the data dir to wipe. */
export const tempArtifacts = (): Promise<readonly string[]> => Promise.resolve([])
