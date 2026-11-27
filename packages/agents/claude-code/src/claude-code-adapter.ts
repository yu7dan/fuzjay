import type { AgentAdapter } from '@fuzjay/contracts'
import { describeRecord } from './claude-activity.js'
import { claudeAwareness } from './claude-awareness.js'
import { sessionFilePath } from './claude-layout.js'
import { resumeCommand, tempArtifacts } from './claude-launch.js'
import { rebaseRecords, toNative, toPortable } from './claude-records.js'
import { CLAUDE_CODE, detectInstall, listSessions } from './claude-sessions.js'

/** Claude Code integration with the full capability set. */
export const claudeCodeAdapter: AgentAdapter = {
  kind: CLAUDE_CODE,
  displayName: 'Claude Code',
  capabilities: {
    capture: 'tail',
    resume: true,
    fork: true,
    inject: ['session-start-hook', 'prompt-hook', 'mcp'],
    guestRedirect: true,
  },
  detect: detectInstall,
  listSessions,
  toPortable,
  toNative,
  sessionFile: (install, ref, cwd) => sessionFilePath(install.os, install.dataDir, cwd, ref.nativeId),
  rebaseRecords,
  describeRecord,
  awareness: claudeAwareness,
  resumeCommand,
  tempArtifacts,
}
