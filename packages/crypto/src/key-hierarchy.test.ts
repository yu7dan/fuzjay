import { describe, expect, it, beforeAll } from 'vitest'
import { encodeHlc, encodeSegmentFile, decodeSegmentFile, parseDeviceId, parseProjectId, utf8Encode, utf8Decode } from '@fuzjay/protocol'
import {
  deriveProjectSubkeys, deviceIdFor, generateDeviceKeys, generateProjectKey, generateRecoveryCode, initCrypto,
  minimalKdf, openSealedForDevice, openSegment, parseRecoveryCode, sealSegment, sealToDevice, segmentHash,
  unwrapProjectKey, unwrapWithPassword, unwrapWithRecoveryCode, wrapProjectKey, wrapWithPassword, wrapWithRecoveryCode,
} from './index.js'

beforeAll(initCrypto)

describe('key hierarchy (integration)', () => {
  it('runs the whole key hierarchy and a segment round trip', () => {
    const ark = new Uint8Array(32).fill(9)
    const pw = wrapWithPassword(ark, 'correct horse', minimalKdf())
    expect(unwrapWithPassword(pw, 'correct horse')).toEqual({ ok: true, value: ark })
    expect(unwrapWithPassword(pw, 'wrong').ok).toBe(false)
    const code = generateRecoveryCode()
    const codeBytes = parseRecoveryCode(code.toLowerCase().replace(/-/g, ' '))
    if (!codeBytes.ok) throw new Error('bad code')
    expect(unwrapWithRecoveryCode(wrapWithRecoveryCode(ark, codeBytes.value), codeBytes.value).ok).toBe(true)
    const dev = generateDeviceKeys()
    expect(openSealedForDevice(sealToDevice(ark, dev.box.publicKey), dev.box)).toEqual({ ok: true, value: ark })
    const device = deviceIdFor(dev.signing.publicKey)
    expect(parseDeviceId(device).ok).toBe(true)
    const project = parseProjectId('0123456789abcdef0123'); if (!project.ok) throw new Error('pid')
    const pk = generateProjectKey(0)
    const unwrapped = unwrapProjectKey(ark, project.value, 0, wrapProjectKey(ark, project.value, pk))
    expect(unwrapped.ok).toBe(true)
    expect(unwrapProjectKey(ark, project.value, 1, wrapProjectKey(ark, project.value, pk)).ok).toBe(false)
    const { contentKey } = deriveProjectSubkeys(pk)
    const hlc = encodeHlc({ wallMs: 1, counter: 0, device })
    const header = { v: 1 as const, project: project.value, device, epoch: 0, firstSeq: 1, lastSeq: 1, prevHash: null, hlcFirst: hlc, hlcLast: hlc }
    const file = sealSegment({ header, plaintext: utf8Encode('[{"hello":"world"}]'), contentKey, signingSecretKey: dev.signing.secretKey })
    const bytes = encodeSegmentFile(file)
    const decoded = decodeSegmentFile(bytes); if (!decoded.ok) throw new Error('decode')
    const opened = openSegment(decoded.value, { contentKey, signingPublicKey: dev.signing.publicKey })
    expect(opened.ok && utf8Decode(opened.value)).toBe('[{"hello":"world"}]')
    const other = generateDeviceKeys()
    expect(openSegment(decoded.value, { contentKey, signingPublicKey: other.signing.publicKey })).toMatchObject({ ok: false, error: { code: 'FJ-CRYPTO-001' } })
    expect(segmentHash(bytes)).toMatch(/^[0-9a-f]{64}$/)
  })
})
