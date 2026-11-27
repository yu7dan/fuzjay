import { describe, expect, it } from 'vitest'
import { isVersionSatisfied } from './version-check.js'

describe('isVersionSatisfied', () => {
  it('handles a minimum version', () => {
    expect(isVersionSatisfied('>=24', 'v24.1.2')).toBe(true)
    expect(isVersionSatisfied('>=25', '24.1.2')).toBe(false)
    expect(isVersionSatisfied('>=3.11', '3.11.0')).toBe(true)
  })

  it('handles caret ranges', () => {
    expect(isVersionSatisfied('^20', '20.11.0')).toBe(true)
    expect(isVersionSatisfied('^20', '21.0.0')).toBe(false)
    expect(isVersionSatisfied('^0.2', '0.2.5')).toBe(true)
    expect(isVersionSatisfied('^0.2', '0.3.0')).toBe(false)
  })

  it('handles tilde ranges', () => {
    expect(isVersionSatisfied('~3.11', '3.11.4')).toBe(true)
    expect(isVersionSatisfied('~3.11', '3.12.0')).toBe(false)
  })

  it('treats a bare version as a matching family', () => {
    expect(isVersionSatisfied('20', '20.11.0')).toBe(true)
    expect(isVersionSatisfied('20', '21.0.0')).toBe(false)
    expect(isVersionSatisfied('1.2.3', '1.2.3')).toBe(true)
    expect(isVersionSatisfied('1.2.3', '1.2.4')).toBe(false)
  })

  it('returns null when it cannot tell', () => {
    expect(isVersionSatisfied('lts/iron', '20.11.0')).toBeNull()
    expect(isVersionSatisfied('20', 'unknown')).toBeNull()
  })
})
