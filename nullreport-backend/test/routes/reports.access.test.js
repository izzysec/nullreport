import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

// Documents the INTENDED read-access model for reports, which is deliberately
// NOT assignment-gated:
//
//   NullReport is a single-tenant, self-hosted tool. Every account in one
//   deployment is a colleague at the same firm. Viewing is a shared workspace;
//   the assignee system gates EDITING, not reading. Critically, viewers can
//   never be assignees (the assignable-users list is admin+editor only, see
//   routes/usersSelf.js), so the viewer role — "can only view reports" — would
//   be completely non-functional if GET were assignment-gated. The list
//   endpoint likewise returns every report to every authenticated user.
//
// This test pins that behaviour so a future "lock down the IDOR" change can't
// silently break the viewer role and the unassigned-editor View flow without a
// failing test forcing a deliberate decision.

let currentUser = null
vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request, reply) => {
    if (!currentUser) return reply.status(401).send({ error: 'Unauthorized' })
    request.user = currentUser
  },
  requireRole: () => async () => {},
  requireReportAssignment: () => async () => {},
}))

import reportsRoutes from '../../src/routes/reports.js'

// A report owned by and assigned to someone OTHER than the requester.
const OTHER_USERS_REPORT = {
  id: 'rpt-1',
  title: "Someone else's report",
  clientName: 'Acme',
  status: 'draft',
  templateId: null,
  createdBy: 'owner-id',
  updatedAt: new Date('2026-01-01'),
  metadata: '{}',
  sections: [],
  findings: [],
  assignees: [{ id: 'owner-id', name: 'Owner' }],
}

function buildApp() {
  const app = Fastify()
  app.decorate('prisma', {
    report: { findUnique: async () => OTHER_USERS_REPORT },
    user: { findUnique: async () => ({ settings: '{}' }) },
  })
  app.register(reportsRoutes, { prefix: '/api/reports' })
  return app
}

describe('GET /api/reports/:id — intended shared-workspace read model', () => {
  it('returns 401 when unauthenticated', async () => {
    currentUser = null
    const res = await buildApp().inject({ method: 'GET', url: '/api/reports/rpt-1' })
    expect(res.statusCode).toBe(401)
  })

  it('lets a viewer read a report they are not assigned to (shared workspace)', async () => {
    currentUser = { id: 'viewer-id', role: 'viewer' }
    const res = await buildApp().inject({ method: 'GET', url: '/api/reports/rpt-1' })
    expect(res.statusCode).toBe(200)
    expect(res.json().id).toBe('rpt-1')
  })

  it('lets an unassigned editor read a report (drives the "View" affordance)', async () => {
    currentUser = { id: 'editor-id', role: 'editor' }
    const res = await buildApp().inject({ method: 'GET', url: '/api/reports/rpt-1' })
    expect(res.statusCode).toBe(200)
    expect(res.json().id).toBe('rpt-1')
  })
})
