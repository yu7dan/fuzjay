import type { Result } from '@fuzjay/std'
import type { ApiError, ApiMethod, ApiParams, ApiResult } from '@fuzjay/api'
import { createAccountHandler, devicesHandler, joinAccountHandler, status } from './account-handlers.js'
import { agentAccessHandler } from './agent-access.js'
import { awarenessStatus, setAwareness } from './awareness-hooks.js'
import { activityHandler, digestHandler } from './awareness.js'
import type { DaemonContext } from './daemon-context.js'
import { environmentHandler } from './environment-handler.js'
import { decideHandler, finishHandler, nextHandler, offerHandler, prepareHandler } from './pair-handlers.js'
import {
  addProjectHandler,
  listProjectsHandler,
  mountProjectHandler,
  resumeHandler,
  sessionsHandler,
  syncHandler,
} from './project-handlers.js'

export type Handlers = {
  readonly [M in ApiMethod]: (ctx: DaemonContext, params: ApiParams<M>) => Promise<Result<ApiResult<M>, ApiError>>
}

/** One handler per API method; the type makes a missing method a compile error. */
export const handlers: Handlers = {
  status: (ctx) => status(ctx),
  'account.create': createAccountHandler,
  'account.join': joinAccountHandler,
  'projects.list': (ctx) => listProjectsHandler(ctx),
  'projects.add': addProjectHandler,
  'projects.mount': mountProjectHandler,
  'project.environment': environmentHandler,
  'sync.now': syncHandler,
  'sessions.list': sessionsHandler,
  'sessions.resume': resumeHandler,
  'awareness.digest': digestHandler,
  'awareness.activity': activityHandler,
  'awareness.status': (ctx) => awarenessStatus(ctx),
  'awareness.set': setAwareness,
  'agents.access': (ctx) => agentAccessHandler(ctx),
  'devices.list': (ctx) => devicesHandler(ctx),
  'pair.offer': (ctx) => offerHandler(ctx),
  'pair.next': nextHandler,
  'pair.decide': decideHandler,
  'pair.prepare': prepareHandler,
  'pair.finish': (ctx) => finishHandler(ctx),
}
