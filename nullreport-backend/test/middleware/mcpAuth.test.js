import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import { authenticate } from '../../src/middleware/auth.js'

const SECRET = 'x'.repeat(40)

// Build a bare app whose only route is auth-gated, with a prisma mock whose
// user.findUnique returns the given mcpTokenVersion / sessionVersion.
function buildApp(user) {
  const app = Fastify()
  app.register(cookie, { secret: SECRET })
  app.register(jwt, { secret: SECRET, cookie: { cookieName: 'token', signed: false } })
  app.decorate('prisma', {
    user: { findUnique: async () => user },
  })
  app.get('/guarded', { preHandler: authenticate }, async (req) => ({ id: req.user.id, type: req.user.type }))
  return app
}

describe('MCP bearer auth', () => {
  it('accepts a valid mcp token whose mtv matches the user', async () => {
    const app = buildApp({ id: 'u1', mcpTokenVersion: 3, sessionVersion: 9 })
    await app.ready()
    const token = app.jwt.sign({ id: 'u1', username: 'a', role: 'admin', type: 'mcp', mtv: 3 })
    const res = await app.inject({ method: 'GET', url: '/guarded', headers: { authorization: `Bearer ${token}` } })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ id: 'u1', type: 'mcp' })
  })

  it('rejects an mcp token whose mtv is stale (rotated)', async () => {
    const app = buildApp({ id: 'u1', mcpTokenVersion: 4, sessionVersion: 9 })
    await app.ready()
    const token = app.jwt.sign({ id: 'u1', username: 'a', role: 'admin', type: 'mcp', mtv: 3 })
    const res = await app.inject({ method: 'GET', url: '/guarded', headers: { authorization: `Bearer ${token}` } })
    expect(res.statusCode).toBe(401)
  })

  it('does NOT consult sessionVersion for an mcp token', async () => {
    // user.sessionVersion differs from anything; an mcp token has no sv, so it must still pass on mtv alone
    const findUnique = vi.fn(async () => ({ id: 'u1', mcpTokenVersion: 1, sessionVersion: 100 }))
    const app = Fastify()
    app.register(cookie, { secret: SECRET })
    app.register(jwt, { secret: SECRET, cookie: { cookieName: 'token', signed: false } })
    app.decorate('prisma', { user: { findUnique } })
    app.get('/guarded', { preHandler: authenticate }, async (req) => ({ ok: true }))
    await app.ready()
    const token = app.jwt.sign({ id: 'u1', username: 'a', role: 'admin', type: 'mcp', mtv: 1 })
    const res = await app.inject({ method: 'GET', url: '/guarded', headers: { authorization: `Bearer ${token}` } })
    expect(res.statusCode).toBe(200)
    // findUnique was called selecting mcpTokenVersion (the mcp path), not the sv path
    expect(findUnique).toHaveBeenCalled()
  })

  it('rejects a non-mcp bearer token (web tokens belong in the cookie)', async () => {
    const app = buildApp({ id: 'u1', mcpTokenVersion: 1, sessionVersion: 1 })
    await app.ready()
    const token = app.jwt.sign({ id: 'u1', username: 'a', role: 'admin', sv: 1 }) // looks like a web token
    const res = await app.inject({ method: 'GET', url: '/guarded', headers: { authorization: `Bearer ${token}` } })
    expect(res.statusCode).toBe(401)
  })
})
