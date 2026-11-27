import type { AgentAdapter } from '@fuzjay/contracts'
import { sessionFilePath } from './codex-layout.js'
import { resumeCommand, tempArtifacts } from './codex-launch.js'
import { rebaseRecords, toNative, toPortable } from './codex-records.js'
import { CODEX, detectInstall, listSessions } from './codex-sessions.js'

/** Codex integration. It has no injection channels yet. */
export const codexAdapter: AgentAdapter = {
  kind: CODEX,
  displayName: 'Codex',
  capabilities: {
    capture: 'tail',
    resume: true,
    fork: true,
    inject: [],
    guestRedirect: true,
  },
  detect: detectInstall,
  listSessions,
  toPortable,
  toNative,
  // Codex derives the rollout path from the creation time, not from the working directory.
  sessionFile: (install, ref, _cwd, createdAtMs) =>
    sessionFilePath(install.os, install.dataDir, ref.nativeId, createdAtMs),
  rebaseRecords,
  resumeCommand,
  tempArtifacts,
}
