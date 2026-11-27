import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { runActivity, runSessions, type ActivityInput, type ToolDeps } from './tools.js'

/** Tool descriptions target an AI caller: what it learns, not how the daemon works. */
const TOOLS = [
  {
    name: 'fuzjay_activity',
    description:
      "What happened recently in this project on the user's other devices and in other agent sessions.",
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'number',
          description: 'Maximum characters of activity to return (default 3000).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'fuzjay_sessions',
    description: "Agent sessions of this project across the user's devices.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
] as const

const textResult = (text: string): { content: { type: 'text'; text: string }[] } => ({
  content: [{ type: 'text', text }],
})

const limitFrom = (args: Readonly<Record<string, unknown>> | undefined): ActivityInput =>
  typeof args?.limit === 'number' ? { limit: args.limit } : {}

function registerTools(server: McpServer, deps: ToolDeps): void {
  // The low-level server takes the JSON Schema declared above; the high-level Tool API requires Zod.
  const daemon = server.server
  daemon.registerCapabilities({ tools: {} })
  daemon.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [...TOOLS] }))
  daemon.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params
    if (name === 'fuzjay_activity') return textResult(await runActivity(deps, limitFrom(args)))
    if (name === 'fuzjay_sessions') return textResult(await runSessions(deps))
    return { ...textResult(`Unknown tool: ${name}`), isError: true }
  })
}

/** Build the MCP server with both Fuzjay tools registered. */
export function createServer(deps: ToolDeps): McpServer {
  const server = new McpServer({ name: 'fuzjay', version: '0.0.0' })
  registerTools(server, deps)
  return server
}

/** Serve MCP over stdio until the client closes the connection. */
export async function serve(deps: ToolDeps): Promise<void> {
  await createServer(deps).connect(new StdioServerTransport())
}
