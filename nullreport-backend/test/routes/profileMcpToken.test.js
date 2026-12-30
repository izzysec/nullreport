import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: async (request) => { request.user = { id: 'u1', username: 'admin', role: 'admin' } },
}))

import profileRoutes from '../../src/routes/profile.js'

function buildApp(calls = {}) {
  const app = Fastify()
  // fake jwt.sign so the route can mint a token without configuring the plugin
  app.decorate('jwt', { sign: (payload, opts) => { calls.signed = { payload, opts }; return 'signed.jwt.value' } })
  app.decorate('prisma', {
    user: {
      update: async ({ where, data, select }) => {
        calls.update = { where, data, select }
        // simulate the incremented value
        return { mcpTokenVersion: 5 }
      },
    },
  })
  app.register(profileRoutes, { prefix: '/api/profile' })
  return app
}

describe('POST /api/profile/mcp-token', () => {
  it('bumps mcpTokenVersion, signs an mcp token, returns it once', async () => {
    const calls = {}
    const app = buildApp(calls)
    const res = await app.inject({ method: 'POST', url: '/api/profile/mcp-token' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ token: 'signed.jwt.value' })
    // incremented the version
    expect(calls.update.data.mcpTokenVersion).toEqual({ increment: 1 })
    // signed an mcp token carrying the NEW version and no sv
    expect(calls.signed.payload).toMatchObject({ id: 'u1', username: 'admin', role: 'admin', type: 'mcp', mtv: 5 })
    expect(calls.signed.payload.sv).toBeUndefined()
    expect(calls.signed.opts).toMatchObject({ expiresIn: '365d' })
  })
})

describe('DELETE /api/profile/mcp-token', () => {
  it('bumps mcpTokenVersion and returns success without a token', async () => {
    const calls = {}
    const app = buildApp(calls)
    const res = await app.inject({ method: 'DELETE', url: '/api/profile/mcp-token' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ success: true })
    expect(calls.update.data.mcpTokenVersion).toEqual({ increment: 1 })
    expect(calls.signed).toBeUndefined() // nothing signed on revoke
  })
})
