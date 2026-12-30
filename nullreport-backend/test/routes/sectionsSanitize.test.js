import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request) => { request.user = { id: 'u1', role: 'admin' } },
  requireReportAssignment: () => async (request) => { request.user = { id: 'u1', role: 'admin' } },
}))
vi.mock('../../src/lib/activityLogger.js', () => ({ logActivity: () => {} }))

import sectionsRoutes from '../../src/routes/sections.js'

function buildApp() {
  const created = {}
  const app = Fastify()
  app.decorate('prisma', {
    report: { findUnique: async () => ({ id: 'r1' }) },
    section: {
      findFirst: async () => null,
      create: async ({ data }) => { created.data = data; return { id: 's1', ...data } },
    },
  })
  app.register(sectionsRoutes, { prefix: '/api/reports' })
  return { app, created }
}

describe('POST /api/reports/:reportId/sections sanitizes content at the write boundary', () => {
  it('strips a live script before it reaches the database', async () => {
    const { app, created } = buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/api/reports/r1/sections',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ title: 'Intro', content: '<p>hello</p><script>steal()</script>' }),
    })
    expect(res.statusCode).toBe(200)
    expect(created.data.content).toContain('<p>hello</p>')
    expect(created.data.content).not.toContain('<script')
    expect(created.data.content).not.toContain('steal()')
  })

  it('keeps a documented payload (escaped text) intact', async () => {
    const { app, created } = buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/api/reports/r1/sections',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ title: 'PoC', content: '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>' }),
    })
    expect(res.statusCode).toBe(200)
    expect(created.data.content).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })
})
