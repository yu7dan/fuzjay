import { assert, property, string, tuple } from 'fast-check'
import { beforeAll, expect, it } from 'vitest'
import { initCrypto } from '../sodium/index.js'
import { pairingSas } from './pairing.js'

beforeAll(initCrypto)

const SIX_DIGITS = /^[0-9]{6}$/
const NUM_RUNS = 100

/** Append a character no generated value can remove: the three inputs stay distinguishable. */
const altered = (value: string): string => `${value}#`

it('a. produces exactly six digits, deterministically', () => {
  assert(
    property(tuple(string(), string(), string()), ([token, approver, applicant]) => {
      const sas = pairingSas(token, approver, applicant)
      expect(sas).toMatch(SIX_DIGITS)
      expect(pairingSas(token, approver, applicant)).toBe(sas)
    }),
    { numRuns: NUM_RUNS },
  )
})

it('b. changes when the token, the approver endpoint or the applicant endpoint changes', () => {
  assert(
    property(tuple(string(), string(), string()), ([token, approver, applicant]) => {
      const sas = pairingSas(token, approver, applicant)
      expect(pairingSas(altered(token), approver, applicant)).not.toBe(sas)
      expect(pairingSas(token, altered(approver), applicant)).not.toBe(sas)
      expect(pairingSas(token, approver, altered(applicant))).not.toBe(sas)
    }),
    { numRuns: NUM_RUNS },
  )
})
