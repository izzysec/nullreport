import { describe, it, expect, vi, afterEach } from 'vitest'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import bcrypt from 'bcrypt'
import authRoutes from '../../src/routes/auth.js'

const SECRET = 'x'.repeat(40)

function buildApp(prisma) {
  const app = Fastify()
  app.register(cookie, { secret: SECRET })
  app.register(jwt, { secret: SECRET, cookie: { cookieName: 'token', signed: false } })
  app.decorate('prisma', prisma)
  app.register(authRoutes, { prefix: '/api/auth' })
  return app
}

function login(app, body) {
  return app.inject({ method: 'POST', url: '/api/auth/login', payload: body })
}

afterEach(() => vi.restoreAllMocks())

describe('POST /api/auth/login', () => {
  it('still performs a bcrypt comparison when the username is unknown (constant time)', async () => {
    const compareSpy = vi.spyOn(bcrypt, 'compare')
    const prisma = { user: { findUnique: async () => null } }

    const res = await login(buildApp(prisma), { username: 'ghost', password: 'whatever' })

    expect(res.statusCode).toBe(401)
    // No early return before hashing — otherwise a missing user answers faster
    // than a wrong password and leaks which usernames exist.
    expect(compareSpy).toHaveBeenCalled()
  })

  it('rejects a wrong password for an existing user with the same generic 401', async () => {
    const hash = await bcrypt.hash('right-password', 10)
    const prisma = { user: { findUnique: async () => ({ id: 'u1', username: 'admin', password: hash, role: 'admin', name: 'Admin' }) } }

    const res = await login(buildApp(prisma), { username: 'admin', password: 'wrong-password' })

    expect(res.statusCode).toBe(401)
    expect(res.json().error).toBe('Invalid credentials')
  })

  it('logs a valid user in and sets the session cookie (happy path intact)', async () => {
    const hash = await bcrypt.hash('right-password', 10)
    const user = { id: 'u1', username: 'admin', password: hash, role: 'admin', name: 'Admin', mustChangePassword: false }
    const prisma = {
      user: {
        findUnique: async () => user,
        update: async () => ({ sessionVersion: 1 }),
      },
    }

    const res = await login(buildApp(prisma), { username: 'admin', password: 'right-password' })

    expect(res.statusCode).toBe(200)
    expect(res.json().username).toBe('admin')
    expect(res.cookies.some(c => c.name === 'token')).toBe(true)
  })

  it('lets the second and third users log in too (no user cap)', async () => {
    const hash = await bcrypt.hash('pw-123456', 10)
    const users = [
      { id: 'u1', username: 'admin', password: hash, role: 'admin', name: 'Admin', mustChangePassword: false, createdAt: new Date('2026-01-01') },
      { id: 'u2', username: 'second', password: hash, role: 'editor', name: 'Second', mustChangePassword: false, createdAt: new Date('2026-01-02') },
      { id: 'u3', username: 'third', password: hash, role: 'viewer', name: 'Third', mustChangePassword: false, createdAt: new Date('2026-01-03') },
    ]
    const prisma = {
      user: {
        findUnique: async ({ where }) => users.find(u => u.username === where.username) || null,
        update: async () => ({ sessionVersion: 1 }),
      },
    }
    const app = buildApp(prisma)

    for (const username of ['admin', 'second', 'third']) {
      const res = await login(app, { username, password: 'pw-123456' })
      expect(res.statusCode, username).toBe(200)
      expect(res.json().username).toBe(username)
      expect(res.cookies.some(c => c.name === 'token')).toBe(true)
    }
  })
})
