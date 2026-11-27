import { handlers, type DaemonContext } from '../service/index.js'

/** Sync every mounted project on a fixed interval. A slow cycle is never overlapped by the next one. */
export function startSyncLoop(ctx: DaemonContext, intervalMs: number): { stop(): void } {
  let running = false
  const tick = async (): Promise<void> => {
    if (running || ctx.unlocked === null) return
    running = true
    try {
      const result = await handlers['sync.now'](ctx, {})
      if (!result.ok) ctx.logger.warn('sync failed', { code: result.error.code })
    } catch (e) {
      ctx.logger.error('sync crashed', { error: String(e) })
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => void tick(), intervalMs)
  void tick()
  return {
    stop: () => {
      clearInterval(timer)
    },
  }
}
