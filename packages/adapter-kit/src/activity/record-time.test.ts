import { describe, expect, it } from 'vitest'
import { jsonRecordTime } from './record-time.js'

describe('jsonRecordTime', () => {
  it('reads a top-level ISO timestamp', () => {
    expect(jsonRecordTime(JSON.stringify({ type: 'user', timestamp: '2026-11-28T09:08:07.000Z' }))).toBe(Date.UTC(2026, 10, 28, 9, 8, 7))
  })
  it('returns null for missing, malformed or non-JSON input', () => {
    expect(jsonRecordTime(JSON.stringify({ type: 'user' }))).toBeNull()
    expect(jsonRecordTime(JSON.stringify({ timestamp: 'yesterday' }))).toBeNull()
    expect(jsonRecordTime(JSON.stringify({ timestamp: 42 }))).toBeNull()
    expect(jsonRecordTime('not json')).toBeNull()
    expect(jsonRecordTime('null')).toBeNull()
  })
})
