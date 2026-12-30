import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request) => { request.user = { id: 'u1', role: 'admin' } },
  requireReportAssignment: () => async (request) => { request.user = { id: 'u1', role: 'admin' } },
}))
vi.mock('../../src/lib/activityLogger.js', () => ({ logActivity: () => {} }))

import sectionsRoutes from '../../src/routes/sections.js'

function buildApp({ existingSection = undefined, duplicate = null } = {}) {
  const captured = {}
  const app = Fastify()
  app.decorate('prisma', {
    report: { findUnique: async () => ({ id: 'r1' }) },
    section: {
      findUnique: async () => existingSection,
      findFirst: async () => duplicate,
      findMany: async () => [], // background image-cleanup after PUT
      update: async ({ data }) => { captured.update = data; return { id: 's1', title: 'T', order: 0, ...data } },
      create: async ({ data }) => { captured.create = data; return { id: 's1', ...data } },
    },
    finding: { findMany: async () => [] }, // background image-cleanup after PUT
  })
  app.register(sectionsRoutes, { prefix: '/api/reports' })
  return { app, captured }
}

function put(app, id, body) {
  return app.inject({
    method: 'PUT',
    url: `/api/reports/r1/sections/${id}`,
    headers: { 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })
}

describe('POST /api/reports/:reportId/sections', () => {
  it('rejects a duplicate section title (409)', async () => {
    const { app } = buildApp({ duplicate: { id: 'other', title: 'Intro' } })
    const res = await app.inject({
      method: 'POST',
      url: '/api/reports/r1/sections',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ title: 'Intro', content: '<p>x</p>' }),
    })
    expect(res.statusCode).toBe(409)
  })
})

describe('PUT /api/reports/:reportId/sections/:id', () => {
  it('sanitizes content on update', async () => {
    const { app, captured } = buildApp({ existingSection: { id: 's1', reportId: 'r1', title: 'Intro' } })
    const res = await put(app, 's1', { content: '<p>ok</p><script>x()</script>' })
    expect(res.statusCode).toBe(200)
    expect(captured.update.content).toContain('<p>ok</p>')
    expect(captured.update.content).not.toContain('<script')
  })

  it('returns 404 when the section does not exist', async () => {
    const { app } = buildApp({ existingSection: null })
    const res = await put(app, 'missing', { content: '<p>x</p>' })
    expect(res.statusCode).toBe(404)
  })

  it('returns 400 when the section belongs to another report', async () => {
    const { app } = buildApp({ existingSection: { id: 's1', reportId: 'OTHER', title: 'Intro' } })
    const res = await put(app, 's1', { content: '<p>x</p>' })
    expect(res.statusCode).toBe(400)
  })
})
