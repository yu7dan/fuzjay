import type { SessionRef } from '@fuzjay/protocol'
import type { AgentContext, AgentInstall, ResumeCommand } from '@fuzjay/contracts'
import { encodeProjectDir, pathApi } from './claude-layout.js'

/** `claude --resume <id>` in the session's directory. Never `--bare`: it disables hooks. */
export const resumeCommand = (install: AgentInstall, ref: SessionRef, cwd: string): ResumeCommand => ({
  program: 'claude',
  args: ['--resume', ref.nativeId],
  cwd,
  env: install.launchEnv,
})

/**
 * Claude Code writes `<tmp>/claude-<uid>/<encoded cwd>/<sessionId>/` even when its data dir is
 * redirected. Returns the ones that exist so guest wipe can remove them.
 */
export async function tempArtifacts(ctx: AgentContext, ref: SessionRef, cwd: string): Promise<readonly string[]> {
  const path = pathApi(ctx.platform.os)
  const roots = ctx.platform.os === 'win32' ? [ctx.platform.tempDir] : ['/tmp', ctx.platform.tempDir]
  const candidates: string[] = []
  for (const root of [...new Set(roots)]) {
    for (const entry of (await ctx.fs.list(root)).filter((e) => e.startsWith('claude-'))) {
      candidates.push(path.join(root, entry, encodeProjectDir(cwd), ref.nativeId))
    }
  }
  const exists = await Promise.all(candidates.map((c) => ctx.fs.stat(c)))
  return candidates.filter((_, i) => exists[i] !== null)
}
