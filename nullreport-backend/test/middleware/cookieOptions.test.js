import { describe, it, expect, afterEach } from 'vitest'
import { tokenCookieOptions } from '../../src/middleware/auth.js'

describe('tokenCookieOptions', () => {
  afterEach(() => { delete process.env.FRONTEND_URL })

  it('is always httpOnly, lax, and root-scoped', () => {
    const opts = tokenCookieOptions('production')
    expect(opts.httpOnly).toBe(true)
    expect(opts.sameSite).toBe('lax')
    expect(opts.path).toBe('/')
  })

  it('sets Secure in production when FRONTEND_URL is unset', () => {
    expect(tokenCookieOptions('production').secure).toBe(true)
  })

  it('does not set Secure in development (so http://localhost works)', () => {
    expect(tokenCookieOptions('development').secure).toBe(false)
    expect(tokenCookieOptions(undefined).secure).toBe(false)
  })

  it('derives Secure from FRONTEND_URL scheme when set', () => {
    process.env.FRONTEND_URL = 'https://reports.example.com'
    expect(tokenCookieOptions('production').secure).toBe(true)

    // Plain HTTP (LAN IP or http domain): Secure off, or the cookie is dropped.
    process.env.FRONTEND_URL = 'http://192.168.1.50:3000'
    expect(tokenCookieOptions('production').secure).toBe(false)

    process.env.FRONTEND_URL = 'http://localhost:3000'
    expect(tokenCookieOptions('production').secure).toBe(false)
  })
})
