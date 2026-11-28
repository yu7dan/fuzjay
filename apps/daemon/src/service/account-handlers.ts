import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiParams, ApiResult } from '@fuzjay/api'
import { createAccount, joinAccount, loadDeviceRegistry, unlockDevice } from '@fuzjay/engine'
import { listMounts } from '@fuzjay/engine'
import { startPeerManager } from '../p2p/index.js'
import { PairingApprover } from '../pairing/index.js'
import { toApiError, useStorage, type DaemonContext } from './daemon-context.js'

export const DAEMON_VERSION = '0.1.0-dev'

export async function status(ctx: DaemonContext): Promise<Result<ApiResult<'status'>, ApiError>> {
  const projects = ctx.ports === null ? 0 : (await listMounts(ctx.ports)).length
  return ok({ version: DAEMON_VERSION, device: ctx.unlocked?.device ?? null, storage: ctx.storageRoot, projects, lastSyncAtMs: ctx.lastSyncAtMs })
}

/** The account's devices from the authenticated registry, plus which ones have a live P2P link. */
export async function devicesHandler(ctx: DaemonContext): Promise<Result<ApiResult<'devices.list'>, ApiError>> {
  if (ctx.ports === null || ctx.unlocked === null) return ok([])
  const registry = await loadDeviceRegistry(ctx.ports, ctx.unlocked)
  const live = ctx.peers?.peers() ?? new Map()
  const me = ctx.unlocked.device
  return ok(
    [...registry.values()]
      .map((r) => ({ id: r.device, name: r.name, os: r.os, addedAtMs: r.createdAtMs, thisDevice: r.device === me, connected: live.has(r.device) }))
      .sort((a, b) => Number(b.thisDevice) - Number(a.thisDevice) || a.addedAtMs - b.addedAtMs),
  )
}

export async function createAccountHandler(
  ctx: DaemonContext,
  p: ApiParams<'account.create'>,
): Promise<Result<ApiResult<'account.create'>, ApiError>> {
  const created = await createAccount(await useStorage(ctx, p.storagePath, p.agentEnv ?? {}), { password: p.password, deviceName: p.deviceName })
  if (!created.ok) return err(toApiError(created.error))
  ctx.unlocked = created.value.unlocked
  await startP2p(ctx)
  return ok({ device: created.value.unlocked.device, recoveryCode: created.value.recoveryCode })
}

export async function joinAccountHandler(
  ctx: DaemonContext,
  p: ApiParams<'account.join'>,
): Promise<Result<ApiResult<'account.join'>, ApiError>> {
  const secret = p.password !== undefined ? { password: p.password } : p.recoveryCode !== undefined ? { recoveryCode: p.recoveryCode } : null
  if (secret === null) return err({ code: 'FJ-API-004', message: 'Provide a password or a recovery code.' })
  const joined = await joinAccount(await useStorage(ctx, p.storagePath, p.agentEnv ?? {}), { secret, deviceName: p.deviceName })
  if (!joined.ok) return err(toApiError(joined.error))
  ctx.unlocked = joined.value
  await startP2p(ctx)
  return ok({ device: joined.value.device })
}

/** On start: reopen the account this device already belongs to, if any. */
export async function unlockOnStart(ctx: DaemonContext): Promise<void> {
  if (ctx.storageRoot === null) return
  const unlocked = await unlockDevice(await useStorage(ctx, ctx.storageRoot))
  if (!unlocked.ok) {
    ctx.logger.warn('could not unlock this device', { code: unlocked.error.code })
    return
  }
  ctx.unlocked = unlocked.value
  await startP2p(ctx)
}

/** Start the P2P fast path. Failure is not fatal: sync keeps working through the storage. */
export async function startP2p(ctx: DaemonContext): Promise<void> {
  if (ctx.env.FUZJAY_P2P === 'off' || ctx.ports === null || ctx.unlocked === null || ctx.peers !== null) return
  const approver = new PairingApprover(ctx.ports, ctx.unlocked)
  ctx.approver = approver
  try {
    ctx.peers = await startPeerManager(ctx.ports, ctx.unlocked, {
      onNotice: () => {
        ctx.requestSync()
      },
      onPair: (request) => approver.handle(request),
    })
  } catch (e) {
    ctx.logger.warn('p2p unavailable, using storage only', { error: String(e) })
  }
}
