import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'
import websocket from '@fastify/websocket'

// These routes pull in real middleware at module load; stub it so this test
// only exercises route registration, not auth logic.
vi.mock('../src/middleware/auth.js', () => ({
  authenticate: async () => {},
  requireReportAssignment: () => async () => {},
  requireRole: () => async () => {},
}))
vi.mock('../src/lib/activityLogger.js', () => ({ logActivity: () => {} }))

import aiRoutes from '../src/routes/ai.js'
import commentsRoutes from '../src/routes/comments.js'
import activityRoutes from '../src/routes/activity.js'
import reportAssigneesRoutes from '../src/routes/reportAssignees.js'
import usersRoutes from '../src/routes/users.js'
import wsRoutes from '../src/routes/ws.js'

// Mirrors src/index.js: each of these route modules is registered with prefix
// '/api' and declares the rest of its path itself. The frontend hardcodes
// these full paths, so this test pins the contract.
async function buildApp() {
  const app = Fastify()
  app.decorate('prisma', {})
  await app.register(websocket)
  await app.register(aiRoutes, { prefix: '/api' })
  await app.register(commentsRoutes, { prefix: '/api' })
  await app.register(activityRoutes, { prefix: '/api' })
  await app.register(reportAssigneesRoutes, { prefix: '/api' })
  await app.register(usersRoutes, { prefix: '/api' })
  await app.register(wsRoutes, { prefix: '/api' })
  await app.ready()
  return app
}

describe('AI, collaboration and user route paths (frontend contract)', () => {
  it('registers every route at the path the frontend calls', async () => {
    const app = await buildApp()
    const expected = [
      ['GET', '/api/ai/models'],
      ['POST', '/api/ai/ollama/pull'],
      ['POST', '/api/ai/generate'],
      ['GET', '/api/reports/:reportId/comments'],
      ['POST', '/api/reports/:reportId/comments'],
      ['PUT', '/api/reports/:reportId/comments/:id'],
      ['DELETE', '/api/reports/:reportId/comments/:id'],
      ['GET', '/api/reports/:reportId/activity'],
      ['PUT', '/api/reports/:id/assignees'],
      ['GET', '/api/users'],
      ['POST', '/api/users'],
      ['PUT', '/api/users/:id'],
      ['DELETE', '/api/users/:id'],
      ['GET', '/api/ws'],
    ]
    for (const [method, url] of expected) {
      expect(app.hasRoute({ method, url }), `${method} ${url}`).toBe(true)
    }
    expect(app.hasRoute({ method: 'GET', url: '/api/reports/reports/:reportId/comments' })).toBe(false)
    await app.close()
  })
})
