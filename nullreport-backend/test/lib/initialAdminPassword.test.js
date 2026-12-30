import { describe, it, expect } from 'vitest'
import { resolveInitialAdminPassword } from '../../src/lib/initialAdminPassword.js'

describe('resolveInitialAdminPassword', () => {
  it('uses ADMIN_INITIAL_PASSWORD when provided', () => {
    const result = resolveInitialAdminPassword({ ADMIN_INITIAL_PASSWORD: 'sup3r-secret' })
    expect(result.password).toBe('sup3r-secret')
    expect(result.generated).toBe(false)
  })

  it('generates a random password when no env override is set', () => {
    const result = resolveInitialAdminPassword({})
    expect(result.generated).toBe(true)
    expect(result.password).not.toBe('admin')
    expect(result.password.length).toBeGreaterThanOrEqual(16)
  })

  it('never produces the same password twice', () => {
    const a = resolveInitialAdminPassword({})
    const b = resolveInitialAdminPassword({})
    expect(a.password).not.toBe(b.password)
  })

  it('ignores a blank env override and generates instead', () => {
    const result = resolveInitialAdminPassword({ ADMIN_INITIAL_PASSWORD: '   ' })
    expect(result.generated).toBe(true)
    expect(result.password.length).toBeGreaterThanOrEqual(16)
  })
})
