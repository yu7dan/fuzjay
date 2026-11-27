import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiMethods, ApiParams, ApiResult } from '@fuzjay/api'
import { completeApplicant, encodePairCode } from '@fuzjay/engine'
import { startApplicant } from '../pairing/index.js'
import { startP2p } from './account-handlers.js'
import { notReady, toApiError, useStorage, type DaemonContext } from './daemon-context.js'

type Reply<M extends keyof ApiMethods> = Promise<Result<ApiResult<M>, ApiError>>

const DEFAULT_WAIT_MS = 10 * 60_000
const p2pRequired = (): ApiError => ({ code: 'FJ-API-012', message: 'Pairing needs the direct connection (P2P), which is not running.' })

export function offerHandler(ctx: DaemonContext): Reply<'pair.offer'> {
  if (ctx.approver === null || ctx.peers === null) return Promise.resolve(err(ctx.unlocked === null ? notReady() : p2pRequired()))
  const offer = ctx.approver.createOffer()
  return Promise.resolve(ok({ code: encodePairCode({ address: ctx.peers.address, ...offer }), expiresAtMs: offer.expiresAtMs }))
}

export async function nextHandler(ctx: DaemonContext, p: ApiParams<'pair.next'>): Reply<'pair.next'> {
  if (ctx.approver === null) return err(notReady())
  return ok(await ctx.approver.next(p.timeoutMs ?? DEFAULT_WAIT_MS))
}

export function decideHandler(ctx: DaemonContext, p: ApiParams<'pair.decide'>): Reply<'pair.decide'> {
  const found = ctx.approver?.decide(p.requestId, p.accept) ?? false
  return Promise.resolve(found ? ok({ device: null }) : err({ code: 'FJ-API-013', message: 'No such pairing request (it may have timed out).' }))
}

export async function prepareHandler(ctx: DaemonContext, p: ApiParams<'pair.prepare'>): Reply<'pair.prepare'> {
  if (ctx.unlocked !== null) return err({ code: 'FJ-API-014', message: 'This device is already part of an account.' })
  const ports = await useStorage(ctx, p.storagePath, p.agentEnv ?? {})
  const applicant = await startApplicant({ code: p.code, deviceName: p.deviceName, os: ports.platform.os })
  if (typeof applicant === 'string') return err({ code: 'FJ-API-015', message: applicant })
  ctx.applicant = applicant
  return ok({ sas: applicant.sas })
}

export async function finishHandler(ctx: DaemonContext): Reply<'pair.finish'> {
  const a = ctx.applicant
  if (a === null || ctx.ports === null) return err({ code: 'FJ-API-016', message: 'Run pair.prepare first.' })
  const grant = await a.transport.pair(a.code.address, a.code.token, a.applicant)
  await a.transport.stop()
  ctx.applicant = null
  if (grant === null) return err({ code: 'FJ-API-017', message: 'The other device refused the request, or it timed out.' })
  const unlocked = await completeApplicant(ctx.ports, a.keys, grant)
  if (!unlocked.ok) return err(toApiError(unlocked.error))
  ctx.unlocked = unlocked.value
  await startP2p(ctx)
  return ok({ device: unlocked.value.device })
}
