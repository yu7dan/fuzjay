import { connect, type Socket } from 'node:net'
import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiMethod, ApiParams, ApiResult } from '../methods/index.js'
import { lineSplitter, type WireRequest, type WireResponse } from './wire.js'

export interface ApiClient {
  call<M extends ApiMethod>(method: M, params: ApiParams<M>): Promise<Result<ApiResult<M>, ApiError>>
  close(): void
}

type Pending = (response: WireResponse) => void

/** Connect to a running daemon. Fails fast with `FJ-API-001` when no daemon is listening. */
export function connectClient(path: string, token: string): Promise<Result<ApiClient, ApiError>> {
  return new Promise((resolve) => {
    const socket = connect(path)
    socket.once('error', (e) => {
      resolve(err({ code: 'FJ-API-001', message: `daemon not reachable: ${e.message}` }))
    })
    socket.once('connect', () => {
      resolve(ok(makeClient(socket, token)))
    })
  })
}

function makeClient(socket: Socket, token: string): ApiClient {
  const pending = new Map<number, Pending>()
  let nextId = 1
  socket.setEncoding('utf8')
  socket.on(
    'data',
    lineSplitter((line) => {
      const response = JSON.parse(line) as WireResponse
      pending.get(response.id)?.(response)
      pending.delete(response.id)
    }),
  )
  socket.on('close', () => {
    for (const reply of pending.values()) reply({ id: 0, error: { code: 'FJ-API-002', message: 'daemon closed the connection' } })
    pending.clear()
  })
  return {
    call: (method, params) =>
      new Promise((resolve) => {
        const id = nextId++
        pending.set(id, (r) => {
          resolve('error' in r ? err(r.error) : ok(r.result as never))
        })
        socket.write(`${JSON.stringify({ id, method, params, token } satisfies WireRequest)}\n`)
      }),
    close: () => {
      socket.end()
    },
  }
}
