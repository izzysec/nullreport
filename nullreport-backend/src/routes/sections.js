import { authenticate, requireReportAssignment } from '../middleware/auth.js'
import { cleanupOrphanedImages } from './uploads.js'
import { logActivity } from '../lib/activityLogger.js'
import { sanitizeRichText } from '../lib/sanitizeRichText.js'

export default async function sectionsRoutes(fastify) {
  const requireAssignment = requireReportAssignment(fastify)

  // Helper to get all content from report (for image cleanup)
  async function getAllReportContent(reportId) {
    const sections = await fastify.prisma.section.findMany({
      where: { reportId },
      select: { content: true }
    })
    const findings = await fastify.prisma.finding.findMany({
      where: { reportId },
      select: { content: true }
    })

    // Section content is plain HTML, finding content is JSON with HTML fields
    const allContent = sections.map(s => s.content)
    findings.forEach(f => {
      try {
        const parsed = JSON.parse(f.content)
        allContent.push(parsed.description || '')
        allContent.push(parsed.details || '')
        allContent.push(parsed.impact || '')
        allContent.push(parsed.remediation || '')
      } catch (e) {}
    })

    return allContent
  }

  // Helper to verify report exists
  async function verifyReportExists(reportId, reply) {
    const report = await fastify.prisma.report.findUnique({
      where: { id: reportId }
    })

    if (!report) {
      reply.status(404).send({ error: 'Report not found' })
      return null
    }

    return report
  }

  // GET /api/reports/:reportId/sections - List all sections for a report
  fastify.get('/:reportId/sections', { preHandler: authenticate }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const sections = await fastify.prisma.section.findMany({
      where: { reportId: request.params.reportId },
      orderBy: { order: 'asc' }
    })

    return sections.map(s => ({
      id: s.id,
      title: s.title,
      content: s.content,
      order: s.order
    }))
  })

  // POST /api/reports/:reportId/sections - Create a new section
  fastify.post('/:reportId/sections', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { title, content, order } = request.body

    if (!title) {
      return reply.status(400).send({ error: 'Title required' })
    }

    // Check for duplicate title in this report
    const duplicate = await fastify.prisma.section.findFirst({
      where: { reportId: request.params.reportId, title: title.trim() }
    })
    if (duplicate) {
      return reply.status(409).send({ error: 'A section with this name already exists' })
    }

    // Get max order if not provided
    let sectionOrder = order
    if (sectionOrder === undefined) {
      const lastSection = await fastify.prisma.section.findFirst({
        where: { reportId: request.params.reportId },
        orderBy: { order: 'desc' }
      })
      sectionOrder = lastSection ? lastSection.order + 1 : 0
    }

    const section = await fastify.prisma.section.create({
      data: {
        title,
        content: sanitizeRichText(content || ''),
        order: sectionOrder,
        reportId: request.params.reportId
      }
    })

    logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'section.created', targetType: 'section', targetId: section.id, targetName: title })

    return {
      id: section.id,
      title: section.title,
      content: section.content,
      order: section.order
    }
  })

  // PUT /api/reports/:reportId/sections/:id - Update a section
  fastify.put('/:reportId/sections/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { title, content, order } = request.body

    // Check section exists and belongs to this report
    const existing = await fastify.prisma.section.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Section not found' })
    }

    if (existing.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Section does not belong to this report' })
    }

    // Check for duplicate title on rename
    if (title !== undefined && title.trim() !== existing.title) {
      const duplicate = await fastify.prisma.section.findFirst({
        where: { reportId: request.params.reportId, title: title.trim(), id: { not: request.params.id } }
      })
      if (duplicate) {
        return reply.status(409).send({ error: 'A section with this name already exists' })
      }
    }

    // Build update data
    const updateData = {}
    if (title !== undefined) updateData.title = title
    if (content !== undefined) updateData.content = sanitizeRichText(content)
    if (order !== undefined) updateData.order = order

    const section = await fastify.prisma.section.update({
      where: { id: request.params.id },
      data: updateData
    })

    if (title !== undefined && title.trim() !== existing.title) {
      logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'section.renamed', targetType: 'section', targetId: section.id, targetName: section.title, meta: { oldName: existing.title } })
    }
    // Body writes — one coalesced "edited" event per 30-min session.
    if (content !== undefined && content !== existing.content) {
      logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'section.edited', targetType: 'section', targetId: section.id, targetName: section.title })
    }

    // Cleanup orphaned images in background (no await)
    if (content !== undefined) {
      getAllReportContent(request.params.reportId).then(allContent => {
        cleanupOrphanedImages(request.params.reportId, allContent)
      }).catch(err => fastify.log.error(err, 'orphan image cleanup failed'))
    }

    return {
      id: section.id,
      title: section.title,
      content: section.content,
      order: section.order
    }
  })

  // DELETE /api/reports/:reportId/sections/:id - Delete a section
  fastify.delete('/:reportId/sections/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    // Check section exists and belongs to this report
    const existing = await fastify.prisma.section.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Section not found' })
    }

    if (existing.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Section does not belong to this report' })
    }

    const deletedTitle = existing.title

    await fastify.prisma.section.delete({
      where: { id: request.params.id }
    })

    logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'section.deleted', targetType: 'section', targetId: request.params.id, targetName: deletedTitle })

    // Cleanup orphaned images in background
    getAllReportContent(request.params.reportId).then(allContent => {
      cleanupOrphanedImages(request.params.reportId, allContent)
    }).catch(err => fastify.log.error(err, 'orphan image cleanup failed'))

    return { success: true }
  })

  // PUT /api/reports/:reportId/sections/reorder - Reorder all sections
  fastify.put('/:reportId/sections/reorder', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { order } = request.body // Array of section IDs in new order

    if (!Array.isArray(order)) {
      return reply.status(400).send({ error: 'Order must be an array of section IDs' })
    }

    // Update each section's order
    await Promise.all(
      order.map((sectionId, index) =>
        fastify.prisma.section.updateMany({
          where: {
            id: sectionId,
            reportId: request.params.reportId
          },
          data: { order: index }
        })
      )
    )

    return { success: true }
  })
}
