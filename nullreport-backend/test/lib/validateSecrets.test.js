import { describe, it, expect } from 'vitest'
import { validateSecrets } from '../../src/lib/validateSecrets.js'

const HEX_64 = 'a'.repeat(64)

describe('validateSecrets', () => {
  it('passes with a strong JWT_SECRET and a 64-char hex ENCRYPTION_KEY', () => {
    const errors = validateSecrets({ JWT_SECRET: 'x'.repeat(32), ENCRYPTION_KEY: HEX_64 })
    expect(errors).toEqual([])
  })

  it('flags a missing JWT_SECRET', () => {
    const errors = validateSecrets({ ENCRYPTION_KEY: HEX_64 })
    expect(errors.some(e => e.includes('JWT_SECRET'))).toBe(true)
  })

  it('flags a too-short JWT_SECRET', () => {
    const errors = validateSecrets({ JWT_SECRET: 'short', ENCRYPTION_KEY: HEX_64 })
    expect(errors.some(e => e.includes('JWT_SECRET'))).toBe(true)
  })

  it('flags a missing ENCRYPTION_KEY', () => {
    const errors = validateSecrets({ JWT_SECRET: 'x'.repeat(32) })
    expect(errors.some(e => e.includes('ENCRYPTION_KEY'))).toBe(true)
  })

  it('flags an ENCRYPTION_KEY that is not 64 hex chars', () => {
    const errors = validateSecrets({ JWT_SECRET: 'x'.repeat(32), ENCRYPTION_KEY: 'nothex' })
    expect(errors.some(e => e.includes('ENCRYPTION_KEY'))).toBe(true)
  })

  it('flags an ENCRYPTION_KEY of the right length but non-hex characters', () => {
    const errors = validateSecrets({ JWT_SECRET: 'x'.repeat(32), ENCRYPTION_KEY: 'z'.repeat(64) })
    expect(errors.some(e => e.includes('ENCRYPTION_KEY'))).toBe(true)
  })

  it('returns every problem at once when both secrets are bad', () => {
    const errors = validateSecrets({})
    expect(errors.length).toBe(2)
  })
})
