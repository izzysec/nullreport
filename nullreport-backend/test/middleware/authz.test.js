import { describe, it, expect } from 'vitest'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import jwt from '@fastify/jwt'
import { requireRole, requireReportAssignment } from '../../src/middleware/auth.js'

const SECRET = 'x'.repeat(40)

// Build an app whose report lookup returns `report`, guard a couple of routes
// with the real middleware, and drive it with signed cookies.
async function buildApp(report) {
  const app = Fastify()
  await app.register(cookie, { secret: SECRET })
  await app.register(jwt, { secret: SECRET, cookie: { cookieName: 'token', signed: false } })
  app.decorate('prisma', {
    user: {
      findUnique: async () => ({ sessionVersion: 0 }), // session check passes
    },
    report: { findUnique: async () => report },
  })
  const requireAssignment = requireReportAssignment(app)
  app.get('/r/:reportId', { preHandler: requireAssignment }, async () => ({ ok: true }))
  app.get('/admin-only', { preHandler: requireRole('admin') }, async () => ({ ok: true }))
  await app.ready()
  return app
}

function as(app, user) {
  const token = app.jwt.sign({ id: user.id, role: user.role, sv: 0 })
  return { cookie: `token=${token}` }
}

describe('requireReportAssignment', () => {
  it('lets an admin reach any report (assignment bypassed)', async () => {
    const app = await buildApp({ assignees: [{ id: 'someone-else' }] })
    const res = await app.inject({ method: 'GET', url: '/r/rpt1', headers: as(app, { id: 'admin1', role: 'admin' }) })
    expect(res.statusCode).toBe(200)
  })

  it('lets an assigned editor through', async () => {
    const app = await buildApp({ assignees: [{ id: 'editor1' }] })
    const res = await app.inject({ method: 'GET', url: '/r/rpt1', headers: as(app, { id: 'editor1', role: 'editor' }) })
    expect(res.statusCode).toBe(200)
  })

  it('blocks an editor who is not assigned to the report (403)', async () => {
    const app = await buildApp({ assignees: [{ id: 'someone-else' }] })
    const res = await app.inject({ method: 'GET', url: '/r/rpt1', headers: as(app, { id: 'editor1', role: 'editor' }) })
    expect(res.statusCode).toBe(403)
  })

  it('blocks a viewer from any write-guarded route (403)', async () => {
    const app = await buildApp({ assignees: [{ id: 'viewer1' }] })
    const res = await app.inject({ method: 'GET', url: '/r/rpt1', headers: as(app, { id: 'viewer1', role: 'viewer' }) })
    expect(res.statusCode).toBe(403)
  })

  it('returns 404 when the report does not exist (editor)', async () => {
    const app = await buildApp(null)
    const res = await app.inject({ method: 'GET', url: '/r/missing', headers: as(app, { id: 'editor1', role: 'editor' }) })
    expect(res.statusCode).toBe(404)
  })

  it('returns 401 with no token', async () => {
    const app = await buildApp({ assignees: [] })
    const res = await app.inject({ method: 'GET', url: '/r/rpt1' })
    expect(res.statusCode).toBe(401)
  })
})

describe('requireRole', () => {
  it('allows the named role', async () => {
    const app = await buildApp(null)
    const res = await app.inject({ method: 'GET', url: '/admin-only', headers: as(app, { id: 'a', role: 'admin' }) })
    expect(res.statusCode).toBe(200)
  })

  it('forbids other roles (403)', async () => {
    const app = await buildApp(null)
    const res = await app.inject({ method: 'GET', url: '/admin-only', headers: as(app, { id: 'e', role: 'editor' }) })
    expect(res.statusCode).toBe(403)
  })

  it('rejects no token (401)', async () => {
    const app = await buildApp(null)
    const res = await app.inject({ method: 'GET', url: '/admin-only' })
    expect(res.statusCode).toBe(401)
  })
})

describe('no limit on how many users hold a session', () => {
  it('lets any number of distinct users through on a live session', async () => {
    const app = await buildApp(null)
    // The prisma mock has no user listing at all: the middleware must not need
    // one (no per-request check of how many users exist).
    for (let i = 1; i <= 5; i++) {
      const res = await app.inject({
        method: 'GET', url: '/admin-only',
        headers: as(app, { id: `admin-${i}`, role: 'admin' }),
      })
      expect(res.statusCode).toBe(200)
    }
  })
})
