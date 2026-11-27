import { deviceIdFor, generateDeviceKeys } from '@fuzjay/crypto'
import { joinAccount, syncProject } from '@fuzjay/engine'
import { toBase64Url } from '@fuzjay/protocol'
import { describe, expect, it } from 'vitest'
import {
  PASSWORD,
  createAccountDevice,
  createWorld,
  failureCode,
  headKey,
  joinDevice,
  linesOf,
  probePorts,
  valueOf,
  writeConversation,
  writeStorageKey,
} from './sync-faults-harness.js'

/** Storage cannot claim to be a device, and the wrong secret must not open an account. */
describe('sync faults: forged devices and wrong secrets', () => {
  it('5. a device record with a bad MAC is ignored as an unknown device while real data syncs', async () => {
    const world = await createWorld('fault-forged-device')
    try {
      const { device: a } = await createAccountDevice(world, 'A')
      await writeConversation(a)
      valueOf(await syncProject(a.ports, a.unlocked, a.mount))

      const keys = generateDeviceKeys()
      const fakeId = deviceIdFor(keys.signing.publicKey)
      const forged = {
        v: 1,
        record: {
          device: fakeId,
          name: 'intruder',
          os: 'linux',
          signingKey: toBase64Url(keys.signing.publicKey),
          boxKey: toBase64Url(keys.box.publicKey),
          createdAtMs: 1,
        },
        mac: toBase64Url(new Uint8Array(32)),
      }
      await writeStorageKey(world, `devices/${fakeId}.json`, JSON.stringify(forged))
      await writeStorageKey(world, headKey(a.mount.id, fakeId), '{}')

      const b = await joinDevice(world, { owner: a, name: 'B', secret: { password: PASSWORD } })
      const report = valueOf(await syncProject(b.ports, b.unlocked, b.mount))
      expect(report.pulled.rejected).toContainEqual({ device: fakeId, reason: 'unknown device' })
      expect(report.pulled.added).toBe(4)
      expect(await linesOf(b)).toHaveLength(4)
    } finally {
      await world.cleanup()
    }
  })

  it('9. wrong password, malformed recovery code and empty storage fail with distinct codes', async () => {
    const world = await createWorld('fault-wrong-secrets')
    try {
      await createAccountDevice(world, 'A')
      const wrongPassword = await joinAccount(await probePorts(world, 'wrong'), { secret: { password: 'not the password' }, deviceName: 'X' })
      expect(failureCode(wrongPassword)).toBe('FJ-CRYPTO-004')
      const malformed = await joinAccount(await probePorts(world, 'malformed'), { secret: { recoveryCode: 'not a code' }, deviceName: 'Y' })
      expect(failureCode(malformed)).toBe('FJ-CRYPTO-003')
    } finally {
      await world.cleanup()
    }

    const empty = await createWorld('fault-empty-storage')
    try {
      const missing = await joinAccount(await probePorts(empty, 'Z'), { secret: { password: PASSWORD }, deviceName: 'Z' })
      expect(failureCode(missing)).toBe('FJ-VAULT-002')
    } finally {
      await empty.cleanup()
    }
  })
})
