import { connectDaemon, dataDirFrom } from './daemon-link.js'
import { serve } from './server.js'

/** MCP stdio server entry point; it never starts the daemon on its own. */
export async function main(argv: readonly string[]): Promise<void> {
  const dataDir = dataDirFrom(argv, process.env)
  await serve({ cwd: process.cwd(), connect: () => connectDaemon(dataDir) })
}
