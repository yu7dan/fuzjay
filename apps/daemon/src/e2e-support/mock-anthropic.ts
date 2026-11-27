import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

/** One Messages API call the mock received, kept verbatim for assertions. */
export interface MockAnthropicRequest {
  readonly url: string
  readonly body: Record<string, unknown>
}

export interface MockAnthropicServer {
  readonly url: string
  readonly requests: readonly MockAnthropicRequest[]
  close(): Promise<void>
}

const DEFAULT_REPLY = 'Acknowledged'

/**
 * A minimal Anthropic Messages API mock: it records every request and answers both streaming and
 * non-streaming calls with a fixed reply, so a real agent can run without a real key.
 */
export async function startMockAnthropic(reply: string = DEFAULT_REPLY): Promise<MockAnthropicServer> {
  const requests: MockAnthropicRequest[] = []
  const server = createServer((req, res) => {
    handleRequest(req, res, reply, requests)
  })
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('mock server has no TCP address')
  return {
    url: `http://127.0.0.1:${String(address.port)}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve()
          else reject(error)
        })
      }),
  }
}

function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  reply: string,
  requests: MockAnthropicRequest[],
): void {
  const chunks: Buffer[] = []
  req.on('data', (chunk: Buffer) => {
    chunks.push(chunk)
  })
  req.on('end', () => {
    const url = req.url ?? ''
    const body = parseBody(Buffer.concat(chunks).toString('utf8'))
    if (req.method === 'POST' && url.includes('/messages')) requests.push({ url, body })
    route(res, url, body, reply)
  })
}

function parseBody(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text)
    return isRecord(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function route(res: ServerResponse, url: string, body: Record<string, unknown>, reply: string): void {
  if (url.includes('/count_tokens')) {
    sendJson(res, { input_tokens: 10 })
    return
  }
  if (!url.includes('/messages')) {
    sendJson(res, {})
    return
  }
  if (body.stream === true) sendStream(res, reply)
  else sendJson(res, message(reply))
}

function message(text: string): Record<string, unknown> {
  return {
    id: 'msg_mock',
    type: 'message',
    role: 'assistant',
    model: 'mock',
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  }
}

function sendJson(res: ServerResponse, value: Record<string, unknown>): void {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(value))
}

function sendStream(res: ServerResponse, text: string): void {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
  for (const [event, data] of streamEvents(text)) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }
  res.end()
}

type StreamEvent = readonly [string, Record<string, unknown>]

function streamEvents(text: string): readonly StreamEvent[] {
  return [
    ['message_start', { type: 'message_start', message: { ...message(''), content: [], stop_reason: null } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    [
      'message_delta',
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } },
    ],
    ['message_stop', { type: 'message_stop' }],
  ]
}
