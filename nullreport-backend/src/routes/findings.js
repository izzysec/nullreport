import { authenticate, requireReportAssignment } from '../middleware/auth.js'
import { cleanupOrphanedImages } from './uploads.js'
import { DEFAULT_SEVERITY_COLORS } from '../defaults.js'
import { logActivity } from '../lib/activityLogger.js'
import { sanitizeFieldMap, sanitizeCustomFields } from '../lib/sanitizeRichText.js'

export default async function findingsRoutes(fastify) {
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

    const allContent = sections.map(s => s.content)
    findings.forEach(f => {
      try {
        const parsed = JSON.parse(f.content)
        // Collect all string values from content (dynamic fields)
        for (const [key, val] of Object.entries(parsed)) {
          if (typeof val === 'string') allContent.push(val)
        }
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

  // Transform DB finding to API response
  function transformFinding(f) {
    let content = {}
    try {
      content = JSON.parse(f.content)
    } catch (e) {
      content = {}
    }

    // Separate metadata from field values
    const { customFields, hiddenFields, ...fieldValues } = content

    return {
      id: f.id,
      title: f.title,
      severity: f.severity,
      score: f.cvssScore,
      cvssVector: f.cvssVector,
      order: f.order,
      ...fieldValues,
      customFields: customFields || [],
      hiddenFields: hiddenFields || []
    }
  }

  // GET /api/reports/:reportId/findings - List all findings for a report
  fastify.get('/:reportId/findings', { preHandler: authenticate }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const findings = await fastify.prisma.finding.findMany({
      where: { reportId: request.params.reportId },
      orderBy: { order: 'asc' }
    })

    return findings.map(transformFinding)
  })

  // POST /api/reports/:reportId/findings - Create a new finding
  fastify.post('/:reportId/findings', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { title, severity, score, cvssVector, order, customFields, hiddenFields, ...fieldValues } = request.body

    if (!title) {
      return reply.status(400).send({ error: 'Title required' })
    }

    if (!severity) {
      return reply.status(400).send({ error: 'Severity required' })
    }

    const user = await fastify.prisma.user.findUnique({ where: { id: request.user.id }, select: { settings: true } })
    let sevKeys = DEFAULT_SEVERITY_COLORS.map(s => s.key)
    try { const s = JSON.parse(user.settings); if (s.severityColors?.length) sevKeys = s.severityColors.map(sc => sc.key) } catch {}
    if (!sevKeys.includes(severity)) {
      return reply.status(400).send({ error: `Invalid severity. Must be one of: ${sevKeys.join(', ')}` })
    }

    // Get max order if not provided
    let findingOrder = order
    if (findingOrder === undefined) {
      const lastFinding = await fastify.prisma.finding.findFirst({
        where: { reportId: request.params.reportId },
        orderBy: { order: 'desc' }
      })
      findingOrder = lastFinding ? lastFinding.order + 1 : 0
    }

    // Validate customFields
    if (customFields && customFields.length > 0) {
      for (const cf of customFields) {
        if (!cf.name || !cf.name.trim()) {
          return reply.status(400).send({ error: 'Each custom field must have a name' })
        }
      }
      const cfNames = customFields.map(cf => cf.name.toLowerCase().trim())
      if (new Set(cfNames).size !== cfNames.length) {
        return reply.status(400).send({ error: 'Custom field names must be unique' })
      }
    }

    // Build content JSON from dynamic field values. Sanitise all rich-text
    // before storage so injected script never lands in the DB (documented
    // payloads, being escaped text, pass through verbatim).
    const content = JSON.stringify({
      ...sanitizeFieldMap(fieldValues),
      customFields: sanitizeCustomFields(customFields || []),
      hiddenFields: hiddenFields || []
    })

    const finding = await fastify.prisma.finding.create({
      data: {
        title,
        severity,
        cvssScore: score || null,
        cvssVector: cvssVector || null,
        order: findingOrder,
        content,
        reportId: request.params.reportId
      }
    })

    logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'finding.created', targetType: 'finding', targetId: finding.id, targetName: title, meta: { severity } })

    return transformFinding(finding)
  })

  // GET /api/reports/:reportId/findings/:id - Get a single finding
  fastify.get('/:reportId/findings/:id', { preHandler: authenticate }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const finding = await fastify.prisma.finding.findUnique({
      where: { id: request.params.id }
    })

    if (!finding) {
      return reply.status(404).send({ error: 'Finding not found' })
    }

    if (finding.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Finding does not belong to this report' })
    }

    return transformFinding(finding)
  })

  // PUT /api/reports/:reportId/findings/:id - Update a finding
  fastify.put('/:reportId/findings/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { title, severity, score, cvssVector, order, customFields, hiddenFields, ...fieldValues } = request.body

    // Check finding exists and belongs to this report
    const existing = await fastify.prisma.finding.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Finding not found' })
    }

    if (existing.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Finding does not belong to this report' })
    }

    // Validate severity if provided
    if (severity !== undefined) {
      const user = await fastify.prisma.user.findUnique({ where: { id: request.user.id }, select: { settings: true } })
      let sevKeys = DEFAULT_SEVERITY_COLORS.map(s => s.key)
      try { const s = JSON.parse(user.settings); if (s.severityColors?.length) sevKeys = s.severityColors.map(sc => sc.key) } catch {}
      if (!sevKeys.includes(severity)) {
        return reply.status(400).send({ error: `Invalid severity. Must be one of: ${sevKeys.join(', ')}` })
      }
    }

    // Build update data
    const updateData = {}
    if (title !== undefined) updateData.title = title
    if (severity !== undefined) updateData.severity = severity
    if (score !== undefined) updateData.cvssScore = score
    if (cvssVector !== undefined) updateData.cvssVector = cvssVector
    if (order !== undefined) updateData.order = order

    // Handle content JSON - merge with existing
    let existingContent = {}
    try {
      existingContent = JSON.parse(existing.content)
    } catch (e) {
      existingContent = {}
    }

    // Validate customFields
    if (customFields && customFields.length > 0) {
      for (const cf of customFields) {
        if (!cf.name || !cf.name.trim()) {
          return reply.status(400).send({ error: 'Each custom field must have a name' })
        }
      }
      const cfNames = customFields.map(cf => cf.name.toLowerCase().trim())
      if (new Set(cfNames).size !== cfNames.length) {
        return reply.status(400).send({ error: 'Custom field names must be unique' })
      }
    }

    // Sanitise rich-text before storage. Use the sanitised values for both the
    // write and the activity-log diff below, so a clean save isn't mistaken for
    // an edit just because sanitisation normalised the markup.
    const safeFieldValues = sanitizeFieldMap(fieldValues)
    const safeCustomFields = customFields !== undefined ? sanitizeCustomFields(customFields) : undefined

    const contentUpdates = { ...safeFieldValues }
    if (safeCustomFields !== undefined) contentUpdates.customFields = safeCustomFields
    if (hiddenFields !== undefined) contentUpdates.hiddenFields = hiddenFields

    if (Object.keys(contentUpdates).length > 0) {
      updateData.content = JSON.stringify({ ...existingContent, ...contentUpdates })
    }

    const finding = await fastify.prisma.finding.update({
      where: { id: request.params.id },
      data: updateData
    })

    // Log activity for structural changes only (not content auto-save)
    if (title !== undefined && title !== existing.title) {
      logActivity(fastify.prisma, {reportId: request.params.reportId, actorId: request.user.id, action: 'finding.renamed', targetType: 'finding', targetId: finding.id, targetName: title, meta: { oldName: existing.title } })
    }
    if (severity !== undefined && severity !== existing.severity) {
      logActivity(fastify.prisma, {reportId: request.params.reportId, actorId: request.user.id, action: 'finding.severity_changed', targetType: 'finding', targetId: finding.id, targetName: finding.title, meta: { from: existing.severity, to: severity } })
    }
    if (score !== undefined && score !== existing.cvssScore) {
      logActivity(fastify.prisma, {reportId: request.params.reportId, actorId: request.user.id, action: 'finding.cvss_changed', targetType: 'finding', targetId: finding.id, targetName: finding.title, meta: { from: existing.cvssScore, to: score } })
    }

    // Content/field writes (the actual writing). Logged as a single coalesced
    // "edited" event per 30-min session, listing which fields were touched —
    // so autosave doesn't spam the feed.
    const editedFields = []
    for (const [key, val] of Object.entries(safeFieldValues)) {
      if (existingContent[key] !== val) {
        editedFields.push(key.replace(/_/g, ' ').replace(/(^|\s)\w/g, c => c.toUpperCase()))
      }
    }
    if (safeCustomFields !== undefined && JSON.stringify(safeCustomFields) !== JSON.stringify(existingContent.customFields || [])) {
      editedFields.push('Custom fields')
    }
    // One coalesced event PER field, so the feed reads "edited the Description"
    // and "edited the Impact" separately rather than lumping them.
    for (const field of editedFields) {
      logActivity(fastify.prisma, { reportId: request.params.reportId, actorId: request.user.id, action: 'finding.edited', targetType: 'finding', targetId: finding.id, targetName: finding.title, meta: { field } })
    }

    // Cleanup orphaned images in background (no await)
    if (Object.keys(contentUpdates).length > 0) {
      getAllReportContent(request.params.reportId).then(allContent => {
        cleanupOrphanedImages(request.params.reportId, allContent)
      }).catch(err => fastify.log.error(err, 'orphan image cleanup failed'))
    }

    return transformFinding(finding)
  })

  // DELETE /api/reports/:reportId/findings/:id - Delete a finding
  fastify.delete('/:reportId/findings/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    // Check finding exists and belongs to this report
    const existing = await fastify.prisma.finding.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Finding not found' })
    }

    if (existing.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Finding does not belong to this report' })
    }

    const deletedTitle = existing.title

    await fastify.prisma.finding.delete({
      where: { id: request.params.id }
    })

    logActivity(fastify.prisma, {reportId: request.params.reportId, actorId: request.user.id, action: 'finding.deleted', targetType: 'finding', targetId: request.params.id, targetName: deletedTitle })

    // Cleanup orphaned images in background
    getAllReportContent(request.params.reportId).then(allContent => {
      cleanupOrphanedImages(request.params.reportId, allContent)
    }).catch(err => fastify.log.error(err, 'orphan image cleanup failed'))

    return { success: true }
  })

  // POST /api/reports/:reportId/findings/:id/duplicate - Duplicate a finding to another report
  fastify.post('/:reportId/findings/:id/duplicate', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { targetReportId } = request.body
    if (!targetReportId) {
      return reply.status(400).send({ error: 'targetReportId is required' })
    }

    // Verify target report exists
    const targetReport = await fastify.prisma.report.findUnique({
      where: { id: targetReportId },
      select: { id: true, assignees: { select: { id: true } } }
    })
    if (!targetReport) {
      return reply.status(404).send({ error: 'Target report not found' })
    }

    // Check user has access to target report (assigned or admin)
    if (request.user.role !== 'admin') {
      const isAssigned = targetReport.assignees.some(a => a.id === request.user.id)
      if (!isAssigned) {
        return reply.status(403).send({ error: 'Forbidden - you are not assigned to the target report' })
      }
    }

    // Get the source finding
    const source = await fastify.prisma.finding.findUnique({
      where: { id: request.params.id }
    })
    if (!source) {
      return reply.status(404).send({ error: 'Finding not found' })
    }
    if (source.reportId !== request.params.reportId) {
      return reply.status(400).send({ error: 'Finding does not belong to this report' })
    }

    // Get max order in target report
    const lastFinding = await fastify.prisma.finding.findFirst({
      where: { reportId: targetReportId },
      orderBy: { order: 'desc' }
    })
    const newOrder = lastFinding ? lastFinding.order + 1 : 0

    // Create duplicate in target report
    const duplicate = await fastify.prisma.finding.create({
      data: {
        title: source.title,
        severity: source.severity,
        cvssScore: source.cvssScore,
        cvssVector: source.cvssVector,
        content: source.content,
        order: newOrder,
        reportId: targetReportId
      }
    })

    logActivity(fastify.prisma, {reportId: targetReportId, actorId: request.user.id, action: 'finding.duplicated', targetType: 'finding', targetId: duplicate.id, targetName: source.title })

    return transformFinding(duplicate)
  })

  // PUT /api/reports/:reportId/findings/reorder - Reorder all findings
  fastify.put('/:reportId/findings/reorder', { preHandler: requireAssignment }, async (request, reply) => {
    const report = await verifyReportExists(request.params.reportId, reply)
    if (!report) return

    const { order } = request.body // Array of finding IDs in new order

    if (!Array.isArray(order)) {
      return reply.status(400).send({ error: 'Order must be an array of finding IDs' })
    }

    // Update each finding's order
    await Promise.all(
      order.map((findingId, index) =>
        fastify.prisma.finding.updateMany({
          where: {
            id: findingId,
            reportId: request.params.reportId
          },
          data: { order: index }
        })
      )
    )

    logActivity(fastify.prisma, {reportId: request.params.reportId, actorId: request.user.id, action: 'findings.reordered', targetType: 'finding', meta: { count: order.length } })

    return { success: true }
  })
}
