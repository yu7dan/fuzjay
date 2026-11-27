import type { DeviceId, ProjectId } from '@fuzjay/protocol'

/**
 * Every key the engine reads or writes in a storage backend. One device only ever writes its own
 * `devices/<id>`, `vault/device-<id>.wrap` and `projects/<pid>/logs/<id>/…` keys.
 */
export const StorageKeys = {
  manifest: 'fuzjay.json',
  passwordWrap: 'vault/password.wrap',
  recoveryWrap: 'vault/recovery.wrap',
  deviceWrap: (d: DeviceId): string => `vault/device-${d}.wrap`,
  deviceRecord: (d: DeviceId): string => `devices/${d}.json`,
  devices: 'devices/',
  presence: (d: DeviceId): string => `presence/${d}.enc`,
  presences: 'presence/',
  projects: 'projects/',
  projectMeta: (p: ProjectId): string => `projects/${p}/meta.enc`,
  projectKey: (p: ProjectId, epoch: number): string => `projects/${p}/keys/epoch-${String(epoch)}.wrap`,
  logs: (p: ProjectId): string => `projects/${p}/logs/`,
  chunk: (p: ProjectId, id: string): string => `projects/${p}/chunks/${id.slice(0, 2)}/${id}`,
  head: (p: ProjectId, d: DeviceId): string => `projects/${p}/logs/${d}/HEAD`,
  segments: (p: ProjectId, d: DeviceId): string => `projects/${p}/logs/${d}/seg/`,
  segment: (p: ProjectId, d: DeviceId, firstSeq: number): string =>
    `projects/${p}/logs/${d}/seg/${String(firstSeq).padStart(12, '0')}.seg`,
} as const
