import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

// Simulate the real auth middleware: reject with 401 unless a test header is
// present. requireReportAssignment is the factory that returns a passthrough —
// we only care that GET image serving sits behind `authenticate`.
vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request, reply) => {
    if (!request.headers['x-test-auth']) {
      return reply.status(401).send({ error: 'Unauthorized' })
    }
  },
  requireReportAssignment: () => async () => {},
}))

import uploadsRoutes from '../../src/routes/uploads.js'

function buildApp() {
  const app = Fastify()
  app.decorate('prisma', { report: { findUnique: async () => ({ id: 'r1' }) } })
  app.register(uploadsRoutes, { prefix: '/api/uploads' })
  return app
}

describe('GET /api/uploads/:reportId/:filename (image serving)', () => {
  it('rejects an unauthenticated request with 401', async () => {
    const app = buildApp()
    const res = await app.inject({ method: 'GET', url: '/api/uploads/r1/photo.png' })
    expect(res.statusCode).toBe(401)
  })

  it('lets an authenticated request through to the handler (404 for a missing file)', async () => {
    const app = buildApp()
    const res = await app.inject({
      method: 'GET',
      url: '/api/uploads/r1/does-not-exist.png',
      headers: { 'x-test-auth': '1' },
    })
    // Past auth: the handler ran and could not find the file on disk.
    expect(res.statusCode).toBe(404)
  })
})
