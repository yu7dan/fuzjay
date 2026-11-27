import { projectSessions, syncProject } from '@fuzjay/engine'
import { describe, expect, it } from 'vitest'
import {
  PASSWORD,
  SESSION,
  appendRecords,
  createAccountDevice,
  createWorld,
  joinDevice,
  linesOf,
  mapLines,
  past,
  record,
  recordsOf,
  setMtime,
  valueOf,
  writeConversation,
} from './sync-faults-harness.js'

const userLine = (uuid: string, parentUuid: string, cwd: string, content: string): string =>
  record({ type: 'user', uuid, parentUuid, cwd, message: { role: 'user', content } })

/** A linear chain across three devices, a fork, and an editor that is still writing. */
describe('sync faults: many devices and local changes', () => {
  it('6. a fresh device sees the same line-by-line history as every other device', async () => {
    const world = await createWorld('fault-three-devices')
    try {
      const { device: a, recoveryCode } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))

      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      await appendRecords(b, [userLine('b5', 'u2', b.root, 'from B one'), userLine('b6', 'b5', b.root, 'from B two')])
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))

      const c = await joinDevice(world, { owner: a, name: 'C', secret: { recoveryCode } })
      valueOf(await syncProject(c.ports, c.unlocked, c.mount))
      await appendRecords(c, [userLine('c7', 'b6', c.root, 'from C one'), userLine('c8', 'c7', c.root, 'from C two')])
      valueOf(await syncProject(c.ports, c.unlocked, c.mount))

      await setMtime(a, past())
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      await setMtime(b, past())
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(await linesOf(a)).toHaveLength(8)
      expect(await linesOf(b)).toHaveLength(8)
      expect(await linesOf(c)).toHaveLength(8)

      const d = await joinDevice(world, { owner: a, name: 'D', secret: { recoveryCode } })
      const report = valueOf(await syncProject(d.ports, d.unlocked, d.mount))
      expect(report.pulled.rejected).toEqual([])
      const dLines = await linesOf(d)
      expect(dLines).toHaveLength(8)
      for (const other of [a, b, c]) expect(mapLines(dLines, d.root, other.root)).toEqual(await linesOf(other))
    } finally {
      await world.cleanup()
    }
  })

  it('7. two devices editing after the same tip keep their own branch and store the divergence', async () => {
    const world = await createWorld('fault-divergence')
    try {
      const { device: a } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))

      await appendRecords(a, [userLine('da5', 'u2', a.root, 'branch A')])
      await appendRecords(b, [userLine('db5', 'u2', b.root, 'branch B')])
      const beforeA = await linesOf(a)
      const beforeB = await linesOf(b)

      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))

      expect(await linesOf(a)).toEqual(beforeA)
      expect(await linesOf(b)).toEqual(beforeB)
      expect((await recordsOf(a)).at(-1)?.uuid).toBe('da5')
      expect((await recordsOf(b)).at(-1)?.uuid).toBe('db5')
      for (const d of [a, b]) {
        const sessions = valueOf(await projectSessions(d.ports, d.unlocked, d.mount))
        expect(sessions.find((s) => s.nativeId === SESSION)?.divergentBranches).toBe(1)
      }
    } finally {
      await world.cleanup()
    }
  })

  it('8. a session touched just now is reported busy, then appended once it is idle', async () => {
    const world = await createWorld('fault-busy-session')
    try {
      const { device: a } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      await appendRecords(b, [userLine('b5', 'u2', b.root, 'busy one'), userLine('b6', 'b5', b.root, 'busy two')])
      valueOf(await syncProject(b.ports, b.unlocked, b.mount))

      await setMtime(a, new Date())
      const busy = valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      expect(busy.restored.busy).toBe(1)
      expect(busy.restored.appended).toBe(0)
      expect(await linesOf(a)).toHaveLength(4)

      await setMtime(a, past())
      const idle = valueOf(await syncProject(a.ports, a.unlocked, a.mount))
      expect(idle.restored.appended).toBe(1)
      const lines = await recordsOf(a)
      expect(lines).toHaveLength(6)
      expect(lines[5]?.uuid).toBe('b6')
    } finally {
      await world.cleanup()
    }
  })
})
