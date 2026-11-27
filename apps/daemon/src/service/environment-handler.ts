import { err, ok, type Result } from '@fuzjay/std'
import type { ApiError, ApiParams, ApiResult } from '@fuzjay/api'
import { findMount } from '@fuzjay/engine'
import { parseProjectId } from '@fuzjay/protocol'
import { projectEnvironment } from '../environment/index.js'
import { notReady, toApiError, type DaemonContext } from './daemon-context.js'

/** Read-only environment plan for one mounted project on this device. */
export async function environmentHandler(
  ctx: DaemonContext,
  p: ApiParams<'project.environment'>,
): Promise<Result<ApiResult<'project.environment'>, ApiError>> {
  if (ctx.ports === null || ctx.unlocked === null) return err(notReady())
  const id = parseProjectId(p.projectId)
  if (!id.ok) return err(toApiError(id.error))
  const mount = await findMount(ctx.ports, id.value)
  if (mount === undefined) return err({ code: 'FJ-API-005', message: `Project ${p.projectId} is not on this device.` })
  return ok(await projectEnvironment(mount.root, process.platform))
}
