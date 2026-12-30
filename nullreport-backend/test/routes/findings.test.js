import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request) => { request.user = { id: 'u1', role: 'admin' } },
  requireReportAssignment: () => async (request) => { request.user = { id: 'u1', role: 'admin' } },
}))
vi.mock('../../src/lib/activityLogger.js', () => ({ logActivity: () => {} }))

import findingsRoutes from '../../src/routes/findings.js'

function buildApp() {
  const created = {}
  const app = Fastify()
  app.decorate('prisma', {
    report: { findUnique: async () => ({ id: 'r1' }) },
    user: { findUnique: async () => ({ settings: '{}' }) },
    finding: {
      findFirst: async () => null,
      create: async ({ data }) => { created.data = data; return { id: 'f1', ...data } },
    },
  })
  app.register(findingsRoutes, { prefix: '/api/reports' })
  return { app, created }
}

function post(app, body) {
  return app.inject({
    method: 'POST',
    url: '/api/reports/r1/findings',
    headers: { 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })
}

describe('POST /api/reports/:reportId/findings', () => {
  it('creates a finding on the happy path', async () => {
    const { app } = buildApp()
    const res = await post(app, { title: 'SQLi', severity: 'high', description: '<p>finding body</p>' })
    expect(res.statusCode).toBe(200)
    expect(res.json().title).toBe('SQLi')
  })

  it('requires a title (400)', async () => {
    const { app } = buildApp()
    const res = await post(app, { severity: 'high' })
    expect(res.statusCode).toBe(400)
  })

  it('requires a severity (400)', async () => {
    const { app } = buildApp()
    const res = await post(app, { title: 'SQLi' })
    expect(res.statusCode).toBe(400)
  })

  it('rejects an unknown severity (400)', async () => {
    const { app } = buildApp()
    const res = await post(app, { title: 'SQLi', severity: 'apocalyptic' })
    expect(res.statusCode).toBe(400)
  })

  it('sanitizes rich-text field values before storage', async () => {
    const { app, created } = buildApp()
    const res = await post(app, {
      title: 'XSS',
      severity: 'high',
      details: '<p>repro</p><script>steal()</script>',
    })
    expect(res.statusCode).toBe(200)
    expect(created.data.content).toContain('<p>repro</p>')
    expect(created.data.content).not.toContain('<script')
    expect(created.data.content).not.toContain('steal()')
  })

  it('preserves a documented payload (escaped text) in a field', async () => {
    const { app, created } = buildApp()
    const res = await post(app, {
      title: 'XSS finding',
      severity: 'high',
      details: '<p>PoC: &lt;script&gt;alert(1)&lt;/script&gt;</p>',
    })
    expect(res.statusCode).toBe(200)
    // JSON-encoded content keeps the escaped payload (< escaping in JSON is fine).
    const stored = JSON.parse(created.data.content)
    expect(stored.details).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })
})
