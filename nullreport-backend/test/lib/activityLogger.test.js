import { describe, it, expect, vi, beforeEach } from 'vitest'

const broadcast = vi.fn()
vi.mock('../../src/routes/ws.js', () => ({ broadcast: (...args) => broadcast(...args) }))

import { logActivity } from '../../src/lib/activityLogger.js'

function fakePrisma({ recents = [] } = {}) {
  const calls = { create: [], update: [] }
  return {
    calls,
    user: { findUnique: async () => ({ name: 'Alice' }) },
    activityEvent: {
      findMany: async () => recents,
      create: async ({ data }) => {
        calls.create.push(data)
        return { id: 'ev1', createdAt: new Date(), ...data }
      },
      update: async ({ where, data }) => {
        calls.update.push({ where, data })
        return { id: where.id, action: 'finding.edited', actorId: 'u1', ...data }
      },
    },
  }
}

describe('logActivity', () => {
  beforeEach(() => broadcast.mockClear())

  it('stores the event and pushes it to the report room', async () => {
    const prisma = fakePrisma()
    await logActivity(prisma, { reportId: 'r1', actorId: 'u1', action: 'finding.created', targetType: 'finding', targetId: 'f1', targetName: 'SQLi' })

    expect(prisma.calls.create).toHaveLength(1)
    expect(prisma.calls.create[0]).toMatchObject({ reportId: 'r1', actorId: 'u1', actorName: 'Alice', action: 'finding.created', targetName: 'SQLi', meta: '{}' })
    expect(broadcast).toHaveBeenCalledTimes(1)
    expect(broadcast.mock.calls[0][0]).toBe('r1')
    expect(broadcast.mock.calls[0][1]).toMatchObject({ type: 'activity', event: { id: 'ev1', action: 'finding.created', actor: { id: 'u1', name: 'Alice' } } })
  })

  it('coalesces a repeat edit of the same field into the recent event', async () => {
    const prisma = fakePrisma({ recents: [{ id: 'old', meta: JSON.stringify({ field: 'Description' }), targetName: 'SQLi' }] })
    await logActivity(prisma, { reportId: 'r1', actorId: 'u1', action: 'finding.edited', targetType: 'finding', targetId: 'f1', meta: { field: 'Description' } })

    expect(prisma.calls.create).toHaveLength(0)
    expect(prisma.calls.update).toHaveLength(1)
    expect(prisma.calls.update[0].where).toEqual({ id: 'old' })
    expect(broadcast).toHaveBeenCalledTimes(1)
  })

  it('never throws when the database write fails', async () => {
    const prisma = fakePrisma()
    prisma.activityEvent.create = async () => { throw new Error('db down') }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(logActivity(prisma, { reportId: 'r1', actorId: 'u1', action: 'finding.created', targetType: 'finding' })).resolves.toBeUndefined()
    expect(broadcast).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
