import { authenticate, requireReportAssignment } from '../middleware/auth.js'
import { logActivity } from '../lib/activityLogger.js'
import { broadcast } from './ws.js'

export default async function commentsRoutes(fastify) {
  const requireAssignment = requireReportAssignment(fastify)

  // GET /api/reports/:reportId/comments - List all comments for a report
  fastify.get('/reports/:reportId/comments', { preHandler: authenticate }, async (request, reply) => {
    const report = await fastify.prisma.report.findUnique({
      where: { id: request.params.reportId }
    })
    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    const comments = await fastify.prisma.comment.findMany({
      where: { reportId: request.params.reportId },
      include: { author: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' }
    })

    return comments
  })

  // POST /api/reports/:reportId/comments - Create a comment
  fastify.post('/reports/:reportId/comments', { preHandler: requireAssignment }, async (request, reply) => {
    const { targetType, targetId, text } = request.body

    if (!targetType || !targetId || !text?.trim()) {
      return reply.status(400).send({ error: 'targetType, targetId, and text are required' })
    }

    if (targetType !== 'section' && targetType !== 'finding') {
      return reply.status(400).send({ error: 'targetType must be "section" or "finding"' })
    }

    // Verify target exists in this report
    let targetName = null
    if (targetType === 'section') {
      const section = await fastify.prisma.section.findFirst({
        where: { id: targetId, reportId: request.params.reportId }
      })
      if (!section) {
        return reply.status(404).send({ error: 'Section not found in this report' })
      }
      targetName = section.title
    } else {
      const finding = await fastify.prisma.finding.findFirst({
        where: { id: targetId, reportId: request.params.reportId }
      })
      if (!finding) {
        return reply.status(404).send({ error: 'Finding not found in this report' })
      }
      targetName = finding.title
    }

    const comment = await fastify.prisma.comment.create({
      data: {
        reportId: request.params.reportId,
        targetType,
        targetId,
        text: text.trim(),
        authorId: request.user.id
      },
      include: { author: { select: { id: true, name: true } } }
    })

    logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'comment.created', targetType: 'comment', targetId: comment.id, targetName, meta: { on: targetType } })
    broadcast(request.params.reportId, { type: 'comment', op: 'created', comment })

    return reply.status(201).send(comment)
  })

  // PUT /api/reports/:reportId/comments/:id - Toggle resolved
  fastify.put('/reports/:reportId/comments/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const { resolved } = request.body

    if (typeof resolved !== 'boolean') {
      return reply.status(400).send({ error: 'resolved (boolean) is required' })
    }

    const existing = await fastify.prisma.comment.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Comment not found' })
    }

    if (existing.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Comment does not belong to this report' })
    }

    const comment = await fastify.prisma.comment.update({
      where: { id: request.params.id },
      data: { resolved },
      include: { author: { select: { id: true, name: true } } }
    })

    logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: resolved ? 'comment.resolved' : 'comment.reopened', targetType: 'comment', targetId: comment.id })
    broadcast(request.params.reportId, { type: 'comment', op: 'updated', comment })

    return comment
  })

  // DELETE /api/reports/:reportId/comments/:id - Delete comment (author or admin only)
  fastify.delete('/reports/:reportId/comments/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const existing = await fastify.prisma.comment.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Comment not found' })
    }

    if (existing.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Comment does not belong to this report' })
    }

    // Only author or admin can delete
    if (existing.authorId !== request.user.id && request.user.role !== 'admin') {
      return reply.status(403).send({ error: 'Only the author or an admin can delete this comment' })
    }

    await fastify.prisma.comment.delete({
      where: { id: request.params.id }
    })
    broadcast(request.params.reportId, { type: 'comment', op: 'deleted', commentId: request.params.id, targetType: existing.targetType, targetId: existing.targetId })

    return { success: true }
  })
}
