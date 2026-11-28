import { jsonRecordTime } from '@fuzjay/adapter-kit'
import type { AgentAdapter } from '@fuzjay/contracts'
import { codexModelAccess } from './codex-access.js'
import { describeRecord } from './codex-activity.js'
import { codexAwareness } from './codex-awareness.js'
import { sessionFilePath } from './codex-layout.js'
import { resumeCommand, tempArtifacts } from './codex-launch.js'
import { rebaseRecords, toNative, toPortable } from './codex-records.js'
import { CODEX, detectInstall, listSessions } from './codex-sessions.js'

/** Codex integration. It has no hooks; MCP is its only awareness channel. */
export const codexAdapter: AgentAdapter = {
  kind: CODEX,
  displayName: 'Codex',
  capabilities: {
    capture: 'tail',
    resume: true,
    fork: true,
    inject: ['mcp'],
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
  describeRecord,
  recordTime: jsonRecordTime,
  awareness: codexAwareness,
  modelAccess: codexModelAccess,
  resumeCommand,
  tempArtifacts,
}
