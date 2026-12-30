import { requireReportAssignment } from '../middleware/auth.js'
import { logActivity } from '../lib/activityLogger.js'

export default async function reportAssigneesRoutes(fastify) {
  const requireAssignment = requireReportAssignment(fastify)

  // PUT /api/reports/:id/assignees - Update report assignees
  fastify.put('/reports/:id/assignees', { preHandler: requireAssignment }, async (request, reply) => {
    const { assigneeIds } = request.body

    if (!Array.isArray(assigneeIds)) {
      return reply.status(400).send({ error: 'assigneeIds must be an array' })
    }

    const report = await fastify.prisma.report.findUnique({
      where: { id: request.params.id },
      select: { createdBy: true }
    })

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Always include the creator
    const idsWithCreator = [...new Set([report.createdBy, ...assigneeIds])]

    // Validate all users exist and are admin or editor
    const users = await fastify.prisma.user.findMany({
      where: { id: { in: idsWithCreator } },
      select: { id: true, role: true }
    })

    const validIds = users
      .filter(u => u.role === 'admin' || u.role === 'editor')
      .map(u => u.id)

    // Ensure creator is always included even if validation would exclude them
    if (!validIds.includes(report.createdBy)) {
      validIds.push(report.createdBy)
    }

    const updated = await fastify.prisma.report.update({
      where: { id: request.params.id },
      data: {
        assignees: { set: validIds.map(id => ({ id })) }
      },
      include: {
        assignees: { select: { id: true, name: true } }
      }
    })

    logActivity(fastify.prisma, { reportId: request.params.id, actorId: request.user.id, action: 'report.assignees_changed', targetType: 'report', meta: { assignees: updated.assignees.map(a => a.name) } })

    return { assignees: updated.assignees }
  })
}
