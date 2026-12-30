import { describe, it, expect, vi } from 'vitest'
import Fastify from 'fastify'

// Act as a signed-in admin for every request.
vi.mock('../../src/middleware/auth.js', () => ({
  requireRole: () => async (request) => { request.user = { id: 'admin1', role: 'admin' } },
}))

import usersRoutes from '../../src/routes/users.js'

function buildApp(existing) {
  const users = [...existing]
  const app = Fastify()
  app.decorate('prisma', {
    user: {
      findMany: async () => users.map(({ id, username, name, role, createdAt }) => ({ id, username, name, role, createdAt })),
      findUnique: async ({ where }) => {
        if (where.id) return users.find(u => u.id === where.id) || null
        return users.find(u => u.username === where.username) || null
      },
      create: async ({ data, select }) => {
        const row = { id: `u${users.length + 1}`, createdAt: new Date(), ...data }
        users.push(row)
        return Object.fromEntries(Object.keys(select).map(k => [k, row[k]]))
      },
    },
  })
  app.register(usersRoutes, { prefix: '/api' })
  return { app, users }
}

const seed = [
  { id: 'admin1', username: 'admin', name: 'Admin', role: 'admin', createdAt: new Date('2026-01-01'), settings: '{}' },
  { id: 'u2', username: 'second', name: 'Second', role: 'editor', createdAt: new Date('2026-01-02'), settings: '{}' },
  { id: 'u3', username: 'third', name: 'Third', role: 'viewer', createdAt: new Date('2026-01-03'), settings: '{}' },
]

describe('user management', () => {
  it('creates a fourth and fifth user with no cap on how many users exist', async () => {
    const { app, users } = buildApp(seed)
    for (const username of ['fourth', 'fifth']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/users',
        payload: { username, password: 'pw-123456', name: username, role: 'editor' },
      })
      expect(res.statusCode, username).toBe(201)
      expect(res.json().username).toBe(username)
    }
    expect(users).toHaveLength(5)
  })

  it('lists every user without an active or over-limit flag', async () => {
    const res = await buildApp(seed).app.inject({ method: 'GET', url: '/api/users' })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body.map(u => u.username)).toEqual(['admin', 'second', 'third'])
    for (const u of body) expect(u).not.toHaveProperty('active')
  })
})
