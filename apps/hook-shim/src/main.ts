import { readFile } from 'node:fs/promises'
import { homedir, platform } from 'node:os'
import { join } from 'node:path'
import { connectClient, socketPath, tokenFileName } from '@fuzjay/api'

/**
 * Called by an agent's hooks (Claude Code: SessionStart, UserPromptSubmit). Prints extra context
 * for the agent, or nothing. It must never slow the agent down or break it: every failure, a
 * missing daemon or a slow answer ends in a silent exit 0 within the deadline.
 */
const DEADLINE_MS = 1000

interface HookInput {
  readonly session_id?: string
  readonly cwd?: string
  readonly hook_event_name?: string
}

const isEvent = (e: unknown): e is 'SessionStart' | 'UserPromptSubmit' => e === 'SessionStart' || e === 'UserPromptSubmit'

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}

async function contextFor(agent: string, home: string | undefined): Promise<string | null> {
  const input = JSON.parse(await readStdin()) as HookInput
  const event = input.hook_event_name
  if (!isEvent(event) || input.session_id === undefined || input.cwd === undefined) return null
  const dataDir = home ?? process.env.FUZJAY_HOME ?? join(homedir(), '.fuzjay')
  const token = (await readFile(join(dataDir, tokenFileName), 'utf8')).trim()
  const client = await connectClient(socketPath(dataDir, platform()), token)
  if (!client.ok) return null
  const reply = await client.value.call('awareness.digest', { cwd: input.cwd, agent, nativeId: input.session_id, event })
  client.value.close()
  if (!reply.ok || reply.value.context === null) return null
  return JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: reply.value.context } })
}

export async function main(argv: readonly string[]): Promise<void> {
  const option = (name: string): string | undefined => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined)
  const agent = option('--agent') ?? 'claude-code'
  const timer = setTimeout(() => process.exit(0), DEADLINE_MS)
  try {
    const output = await contextFor(agent, option('--home'))
    if (output !== null) process.stdout.write(output)
  } catch {
    // fail open: the agent continues without extra context
  }
  clearTimeout(timer)
  process.exit(0)
}
