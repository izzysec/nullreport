import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import bcrypt from 'bcrypt'

// Inject a logged-in user and a real-ish cookie options helper.
vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request) => { request.user = { id: 'u1' } },
  tokenCookieOptions: () => ({ httpOnly: true, sameSite: 'lax', path: '/', secure: false, maxAge: 1000 }),
}))

import authRoutes from '../../src/routes/auth.js'

const SECRET = 'x'.repeat(40)

async function buildApp(prisma) {
  const app = Fastify()
  await app.register(cookie, { secret: SECRET })
  await app.register(jwt, { secret: SECRET, cookie: { cookieName: 'token', signed: false } })
  app.decorate('prisma', prisma)
  await app.register(authRoutes, { prefix: '/api/auth' })
  return app
}

describe('POST /api/auth/change-password', () => {
  it('bumps sessionVersion (kills other sessions) and re-issues the current cookie', async () => {
    const hash = await bcrypt.hash('old-pass', 10)
    let updateArgs
    const prisma = {
      user: {
        findUnique: async () => ({ id: 'u1', username: 'admin', role: 'admin', password: hash }),
        update: async (args) => { updateArgs = args; return { sessionVersion: 7 } },
      },
    }

    const app = await buildApp(prisma)
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      payload: { currentPassword: 'old-pass', newPassword: 'new-pass-123' },
    })

    expect(res.statusCode).toBe(200)
    expect(updateArgs.data.sessionVersion).toEqual({ increment: 1 })
    // The current device must stay logged in: a fresh token cookie is set.
    expect(res.cookies.some(c => c.name === 'token' && c.value)).toBe(true)
  })

  it('rejects a wrong current password and does not touch sessionVersion', async () => {
    const hash = await bcrypt.hash('old-pass', 10)
    let updateCalled = false
    const prisma = {
      user: {
        findUnique: async () => ({ id: 'u1', username: 'admin', role: 'admin', password: hash }),
        update: async () => { updateCalled = true; return {} },
      },
    }

    const app = await buildApp(prisma)
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/change-password',
      payload: { currentPassword: 'WRONG', newPassword: 'new-pass-123' },
    })

    expect(res.statusCode).toBe(401)
    expect(updateCalled).toBe(false)
  })
})
