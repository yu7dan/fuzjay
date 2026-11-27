import type { EventMeta } from '@fuzjay/protocol'

/**
 * The one total order of events every device agrees on: encoded HLC (which already sorts by
 * time, counter and device), then device, then sequence number. Folding in this order is what
 * makes projections independent of arrival order.
 */
export function compareEvents(a: EventMeta, b: EventMeta): number {
  if (a.hlc !== b.hlc) return a.hlc < b.hlc ? -1 : 1
  if (a.device !== b.device) return a.device < b.device ? -1 : 1
  return a.seq - b.seq
}
