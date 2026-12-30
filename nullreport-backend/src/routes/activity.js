import { authenticate } from '../middleware/auth.js'

export default async function activityRoutes(fastify) {
  // GET /api/reports/:reportId/activity - Cursor-paginated activity feed
  fastify.get('/reports/:reportId/activity', { preHandler: authenticate }, async (request, reply) => {
    const { reportId } = request.params
    const { cursor } = request.query
    const limit = 25

    const report = await fastify.prisma.report.findUnique({ where: { id: reportId } })
    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    const queryArgs = {
      where: { reportId },
      include: { actor: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
    }

    if (cursor) {
      queryArgs.cursor = { id: cursor }
      queryArgs.skip = 1
    }

    const events = await fastify.prisma.activityEvent.findMany(queryArgs)

    let nextCursor = null
    if (events.length > limit) {
      events.pop()
      nextCursor = events[events.length - 1].id
    }

    const data = events.map(e => ({
      id: e.id,
      action: e.action,
      targetType: e.targetType,
      targetId: e.targetId,
      targetName: e.targetName,
      meta: JSON.parse(e.meta),
      createdAt: e.createdAt,
      actor: e.actor || { id: null, name: e.actorName },
    }))

    return { data, nextCursor }
  })
}
