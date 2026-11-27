import { syncProject } from '@fuzjay/engine'
import { describe, expect, it } from 'vitest'
import {
  PASSWORD,
  appendRecords,
  createAccountDevice,
  createWorld,
  fileExists,
  flipByteFromEnd,
  headKey,
  joinDevice,
  linesOf,
  past,
  raiseHeadLastSeq,
  readHeadJson,
  record,
  recordsOf,
  segmentKey,
  sessionFile,
  setMtime,
  storagePath,
  valueOf,
  withPutFailure,
  writeConversation,
  writeStorageKey,
} from './sync-faults-harness.js'

/** Storage that lies at the worst moments: a failed publish, a stray file, tampered bytes. */
describe('sync faults: storage behaves badly', () => {
  it('1. an interrupted HEAD publish is retried and every event reaches B exactly once', async () => {
    const world = await createWorld('fault-interrupted')
    try {
      const { device: account } = await createAccountDevice(world, 'A')
      const a = withPutFailure(account, (key) => key === headKey(account.mount.id, account.unlocked.device))
      await writeConversation(a)

      await expect(syncProject(a.ports, a.unlocked, a.mount)).rejects.toThrow('injected storage failure')

      const retry = valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      expect(retry.published).toBeGreaterThan(0)

      const b = await joinDevice(world, { owner: account, name: 'B', secret: { password: PASSWORD } })
      const report = valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(report.pulled.rejected).toEqual([])
      expect(report.pulled.added).toBe(4)

      const aRecords = await recordsOf(a)
      const bRecords = await recordsOf(b)
      expect(bRecords).toHaveLength(aRecords.length)
      const uuids = bRecords.flatMap((r) => (typeof r.uuid === 'string' ? [r.uuid] : []))
      expect(new Set(uuids).size).toBe(uuids.length)
    } finally {
      await world.cleanup()
    }
  })

  it('2. a half-written segment beyond HEAD is ignored, and the real segment at that key is accepted', async () => {
    const world = await createWorld('fault-half-written')
    try {
      const { device: a } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      const project = a.mount.id
      const device = a.unlocked.device
      const nextFirst = (await readHeadJson(world, project, device)).head.lastSeq + 1
      const nextKey = segmentKey(project, device, nextFirst)
      await writeStorageKey(world, nextKey, 'junk: a publish that stopped before HEAD')

      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      const first = valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(first.pulled.rejected).toEqual([])
      expect(await linesOf(b)).toHaveLength(4)

      await appendRecords(a, [record({ type: 'user', uuid: 'a5', parentUuid: 'u2', cwd: a.root, message: { role: 'user', content: 'go on' } })])
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      await setMtime(b, past())
      const second = valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(second.pulled.rejected).toEqual([])
      const lines = await recordsOf(b)
      expect(lines).toHaveLength(5)
      expect(lines[4]?.uuid).toBe('a5')
    } finally {
      await world.cleanup()
    }
  })

  it('3. a tampered segment is reported with a crypto/segment code and earlier segments survive', async () => {
    const world = await createWorld('fault-tampered-segment')
    try {
      const { device: a } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      const project = a.mount.id
      const device = a.unlocked.device
      const secondFirst = (await readHeadJson(world, project, device)).head.lastSeq + 1
      await appendRecords(a, [
        record({ type: 'user', uuid: 'a5', parentUuid: 'u2', cwd: a.root, message: { role: 'user', content: 'next' } }),
        record({ type: 'assistant', uuid: 'a6', parentUuid: 'a5', cwd: a.root, message: { role: 'assistant', content: 'done' } }),
      ])
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      await flipByteFromEnd(storagePath(world, segmentKey(project, device, secondFirst)), 65)

      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      const report = valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(report.pulled.rejected).toHaveLength(1)
      expect(report.pulled.rejected[0]?.device).toBe(device)
      expect(report.pulled.rejected[0]?.reason).toMatch(/^FJ-(CRYPTO-001|SEG-001)/)
      expect(report.restored.created).toBe(1)
      expect(await linesOf(b)).toHaveLength(4)
    } finally {
      await world.cleanup()
    }
  })

  it('4. a tampered HEAD is rejected by signature verification and yields nothing new', async () => {
    const world = await createWorld('fault-tampered-head')
    try {
      const { device: a } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      await raiseHeadLastSeq(world, a.mount.id, a.unlocked.device, 50)

      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      const report = valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(report.pulled.rejected).toContainEqual({ device: a.unlocked.device, reason: 'HEAD signature invalid' })
      expect(report.pulled.added).toBe(0)
      expect(report.restored.created).toBe(0)
      expect(await fileExists(sessionFile(b))).toBe(false)
    } finally {
      await world.cleanup()
    }
  })
})
