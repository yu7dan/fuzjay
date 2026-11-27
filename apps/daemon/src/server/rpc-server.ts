import { chmod, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { join } from 'node:path'
import { lineSplitter, socketPath, tokenFileName, type ApiMethod, type WireRequest, type WireResponse } from '@fuzjay/api'
import { randomBytes } from '@fuzjay/crypto'
import { toHex } from '@fuzjay/protocol'
import { handlers, type DaemonContext } from '../service/index.js'

/**
 * Serve the local API. Only the same OS user can connect: the socket is 0600 and every request
 * must carry the token from a 0600 file in the data directory, rotated at every start.
 */
export async function startRpcServer(ctx: DaemonContext, os: string): Promise<{ close(): Promise<void> }> {
  const token = toHex(randomBytes(32))
  await writeFile(join(ctx.dataDir, tokenFileName), token, { mode: 0o600 })
  const path = socketPath(ctx.dataDir, os)
  if (os !== 'win32') await rm(path, { force: true })
  const server = createServer((socket) => {
    serve(ctx, socket, token)
  })
  await new Promise<void>((resolve) => server.listen(path, resolve))
  if (os !== 'win32') await chmod(path, 0o600)
  ctx.logger.info('daemon listening', { path })
  return { close: () => closeServer(server) }
}

function serve(ctx: DaemonContext, socket: Socket, token: string): void {
  socket.setEncoding('utf8')
  socket.on(
    'data',
    lineSplitter((line) => {
      void respond(ctx, line, token).then((response) => socket.write(`${JSON.stringify(response)}\n`))
    }),
  )
  socket.on('error', () => socket.destroy())
}

async function respond(ctx: DaemonContext, line: string, token: string): Promise<WireResponse> {
  let request: WireRequest
  try {
    request = JSON.parse(line) as WireRequest
  } catch {
    return { id: 0, error: { code: 'FJ-API-007', message: 'malformed request' } }
  }
  if (request.token !== token) return { id: request.id, error: { code: 'FJ-API-008', message: 'invalid token' } }
  const handler = handlers[request.method as ApiMethod] as ((c: DaemonContext, p: unknown) => ReturnType<(typeof handlers)['status']>) | undefined
  if (handler === undefined) return { id: request.id, error: { code: 'FJ-API-009', message: `unknown method ${request.method}` } }
  try {
    const result = await handler(ctx, request.params ?? {})
    return result.ok ? { id: request.id, result: result.value } : { id: request.id, error: result.error }
  } catch (e) {
    ctx.logger.error('handler failed', { method: request.method, error: String(e) })
    return { id: request.id, error: { code: 'FJ-API-010', message: 'internal error' } }
  }
}

const closeServer = (server: Server): Promise<void> =>
  new Promise((resolve) => {
    server.close(() => {
      resolve()
    })
  })
