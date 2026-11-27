import { describe, expect, it } from 'vitest'
import { createConsoleLogger } from './logger.js'

function capture(): { lines: string[]; write: (line: string) => void } {
  const lines: string[] = []
  return { lines, write: (line) => lines.push(line) }
}

function parseLine(line: string | undefined): Record<string, unknown> {
  if (line === undefined) throw new Error('expected one log line')
  const parsed: unknown = JSON.parse(line)
  if (typeof parsed !== 'object' || parsed === null) throw new Error('expected a JSON object')
  return parsed as Record<string, unknown>
}

describe('createConsoleLogger', () => {
  it('writes one JSON line per entry with t, level and msg', () => {
    const out = capture()
    createConsoleLogger({ write: out.write }).info('session resumed', { project: 'p1' })
    expect(out.lines).toHaveLength(1)
    const entry = parseLine(out.lines[0])
    expect(entry.level).toBe('info')
    expect(entry.msg).toBe('session resumed')
    expect(typeof entry.t).toBe('string')
    expect(Number.isNaN(Date.parse(String(entry.t)))).toBe(false)
    expect(entry.project).toBe('p1')
  })

  it('carries the level that was called', () => {
    const out = capture()
    const logger = createConsoleLogger({ write: out.write })
    logger.debug('a')
    logger.warn('b')
    logger.error('c')
    expect(out.lines.map((line) => parseLine(line).level)).toEqual(['warn', 'error'])
  })

  it('filters entries below the configured level', () => {
    const out = capture()
    const logger = createConsoleLogger({ level: 'debug', write: out.write })
    logger.debug('seen')
    expect(out.lines).toHaveLength(1)
    const quiet = capture()
    createConsoleLogger({ level: 'error', write: quiet.write }).warn('hidden')
    expect(quiet.lines).toEqual([])
  })

  it('merges child fields with call fields over the parent', () => {
    const out = capture()
    const child = createConsoleLogger({ write: out.write }).child({
      project: 'p1',
      device: 'd1',
    })
    child.info('hello', { device: 'd2', attempt: 2 })
    const entry = parseLine(out.lines[0])
    expect(entry.project).toBe('p1')
    expect(entry.device).toBe('d2')
    expect(entry.attempt).toBe(2)
  })

  it('redacts values of fields whose name looks secret', () => {
    const out = capture()
    createConsoleLogger({ write: out.write }).info('vault unlocked', {
      apiKey: 'abc',
      accessToken: 'def',
      clientSecret: 'ghi',
      password: 'jkl',
      signature: 'mno',
      project: 'p1',
      attempt: 3,
    })
    const entry = parseLine(out.lines[0])
    for (const name of ['apiKey', 'accessToken', 'clientSecret', 'password', 'signature']) {
      expect(entry[name]).toBe('[redacted]')
    }
    expect(entry.project).toBe('p1')
    expect(entry.attempt).toBe(3)
  })

  it('lets reserved keys win over fields', () => {
    const out = capture()
    createConsoleLogger({ write: out.write }).info('real', { level: 'fake', msg: 'fake', t: 'fake' })
    const entry = parseLine(out.lines[0])
    expect(entry.level).toBe('info')
    expect(entry.msg).toBe('real')
    expect(entry.t).not.toBe('fake')
  })
})
