import { authenticate, requireRole, requireReportAssignment } from '../middleware/auth.js'
import { deleteReportUploads } from './uploads.js'
import { DEFAULT_FINDING_FIELDS, DEFAULT_SECTIONS, DEFAULT_METADATA_FIELDS } from '../defaults.js'
import { logActivity } from '../lib/activityLogger.js'

export default async function reportsRoutes(fastify) {
  const requireAssignment = requireReportAssignment(fastify)

  // GET /api/reports/clients - Client names for pickers: the union of the
  // saved roster (settings.clients) and any names already used on reports,
  // so a client added in Settings shows up even before a report uses it.
  fastify.get('/clients', { preHandler: authenticate }, async (request) => {
    const [rows, user] = await Promise.all([
      fastify.prisma.report.findMany({
        select: { clientName: true },
        distinct: ['clientName'],
      }),
      fastify.prisma.user.findUnique({ where: { id: request.user.id }, select: { settings: true } }),
    ])
    let roster = []
    try { roster = JSON.parse(user?.settings || '{}').clients || [] } catch {}
    const names = new Set([...rows.map(r => r.clientName), ...roster].filter(Boolean))
    return [...names].sort((a, b) => a.localeCompare(b))
  })

  // POST /api/reports/clients/rename - Rename a client across ALL its reports.
  // If `to` already exists, the two merge (both end up under `to`).
  fastify.post('/clients/rename', { preHandler: requireRole('admin') }, async (request, reply) => {
    const from = (request.body?.from || '').trim()
    const to = (request.body?.to || '').trim()
    if (!from || !to) return reply.code(400).send({ error: 'Both the current and new client name are required' })
    if (from === to) return { renamed: 0 }
    const result = await fastify.prisma.report.updateMany({
      where: { clientName: from },
      data: { clientName: to },
    })
    return { renamed: result.count }
  })

  // POST /api/reports/clients/delete - Clear a client off all its reports.
  // The reports survive; they just lose the client label (and the client
  // drops out of the list since nothing references it anymore).
  fastify.post('/clients/delete', { preHandler: requireRole('admin') }, async (request, reply) => {
    const name = (request.body?.name || '').trim()
    if (!name) return reply.code(400).send({ error: 'Client name is required' })
    const result = await fastify.prisma.report.updateMany({
      where: { clientName: name },
      data: { clientName: '' },
    })
    return { cleared: result.count }
  })

  // GET /api/reports - List all reports (cursor-paginated, filterable, sortable)
  fastify.get('/', { preHandler: authenticate }, async (request) => {
    const { cursor, status, client, sortBy } = request.query
    const limit = Math.max(1, Math.min(100, parseInt(request.query.limit, 10) || 20))

    // Build where clause
    const where = {}
    if (status) where.status = status
    if (client) where.clientName = client

    // Build orderBy with id tiebreaker for deterministic cursor pagination
    let orderBy
    if (sortBy === 'title') {
      orderBy = [{ title: 'asc' }, { id: 'asc' }]
    } else {
      orderBy = [{ updatedAt: 'desc' }, { id: 'desc' }]
    }

    const queryArgs = {
      where,
      include: {
        findings: {
          select: { severity: true }
        },
        user: {
          select: { name: true }
        },
        assignees: {
          select: { id: true, name: true }
        }
      },
      orderBy,
      take: limit + 1
    }

    if (cursor) {
      queryArgs.cursor = { id: cursor }
      queryArgs.skip = 1
    }

    const reports = await fastify.prisma.report.findMany(queryArgs)

    let nextCursor = null
    if (reports.length > limit) {
      reports.pop()
      nextCursor = reports[reports.length - 1].id
    }

    // Transform to include finding counts
    const data = reports.map(report => {
      const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }
      report.findings.forEach(f => {
        if (counts[f.severity] !== undefined) counts[f.severity]++
      })

      return {
        id: report.id,
        title: report.title,
        client: report.clientName,
        status: report.status,
        templateId: report.templateId,
        createdBy: report.createdBy,
        createdByName: report.user?.name,
        updatedAt: report.updatedAt,
        findings: counts,
        assignees: report.assignees
      }
    })

    return { data, nextCursor }
  })

  // POST /api/reports - Create a new report
  fastify.post('/', { preHandler: requireRole('admin', 'editor') }, async (request, reply) => {
    const { title, client, templateId } = request.body

    if (!title || !client) {
      return reply.status(400).send({ error: 'Title and client required' })
    }

    if (!templateId) {
      return reply.status(400).send({ error: 'Template selection required' })
    }

    // Validate template exists
    const template = await fastify.prisma.reportTemplate.findUnique({
      where: { id: templateId }
    })
    if (!template) {
      return reply.status(400).send({ error: 'Selected template not found' })
    }

    // Get user's settings to snapshot into the report
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true }
    })
    let findingFields = DEFAULT_FINDING_FIELDS
    let defaultSections = DEFAULT_SECTIONS
    let defaultMetadataFields = DEFAULT_METADATA_FIELDS
    try {
      const settings = JSON.parse(user.settings)
      if (settings.findingFields) findingFields = settings.findingFields
      if (settings.defaultSections) defaultSections = settings.defaultSections
      if (settings.defaultMetadataFields) defaultMetadataFields = settings.defaultMetadataFields
    } catch {}

    // Build metadata fields from defaults (with empty values and numeric IDs)
    const baseId = Date.now()
    const metadataFields = defaultMetadataFields.map((f, i) => ({
      id: baseId + i,
      name: f.name,
      type: f.type,
      value: ''
    }))

    const report = await fastify.prisma.report.create({
      data: {
        title,
        clientName: client,
        status: 'draft',
        metadata: JSON.stringify({ fields: metadataFields, findingFields }),
        createdBy: request.user.id,
        templateId,
        assignees: { connect: { id: request.user.id } }
      }
    })

    // Bulk-create default sections
    if (defaultSections.length > 0) {
      await fastify.prisma.section.createMany({
        data: defaultSections.map(s => ({
          reportId: report.id,
          title: s.label,
          content: s.defaultContent || '',
          order: s.order
        }))
      })
    }

    logActivity(fastify.prisma, { reportId: report.id, actorId: request.user.id, action: 'report.created', targetType: 'report', targetId: report.id, targetName: report.title })

    return {
      id: report.id,
      title: report.title,
      client: report.clientName,
      status: report.status,
      templateId: report.templateId,
      updatedAt: report.updatedAt,
      findings: { critical: 0, high: 0, medium: 0, low: 0, info: 0 }
    }
  })

  // GET /api/reports/:id - Get a single report with all details
  fastify.get('/:id', { preHandler: authenticate }, async (request, reply) => {
    const report = await fastify.prisma.report.findUnique({
      where: { id: request.params.id },
      include: {
        sections: {
          orderBy: { order: 'asc' }
        },
        findings: {
          orderBy: { order: 'asc' }
        },
        assignees: {
          select: { id: true, name: true }
        }
      }
    })

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Parse metadata JSON
    let fields = []
    let findingFields = DEFAULT_FINDING_FIELDS
    try {
      const metadata = JSON.parse(report.metadata)
      fields = metadata.fields || []
      if (metadata.findingFields) findingFields = metadata.findingFields
    } catch (e) {
      fields = []
    }

    // Transform sections
    const sections = report.sections.map(s => ({
      id: s.id,
      title: s.title,
      content: s.content
    }))

    // Transform findings (parse JSON content)
    const findings = report.findings.map(f => {
      let content = {}
      try {
        content = JSON.parse(f.content)
      } catch (e) {
        content = {}
      }

      // Build finding object with dynamic field values
      const finding = {
        id: f.id,
        title: f.title,
        severity: f.severity,
        score: f.cvssScore,
        cvssVector: f.cvssVector,
        customFields: content.customFields || [],
        hiddenFields: content.hiddenFields || []
      }

      // Add all finding field values from content
      for (const ff of findingFields) {
        finding[ff.key] = content[ff.key] || ''
      }

      return finding
    })

    return {
      id: report.id,
      title: report.title,
      client: report.clientName,
      status: report.status,
      templateId: report.templateId,
      createdBy: report.createdBy,
      updatedAt: report.updatedAt,
      fields,
      findingFields,
      sections,
      findings,
      assignees: report.assignees
    }
  })

  // PUT /api/reports/:id - Update report metadata
  fastify.put('/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const { title, client, status, fields, templateId } = request.body

    // Check report exists
    const existing = await fastify.prisma.report.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Build update data
    const updateData = {}
    if (title !== undefined) updateData.title = title
    if (client !== undefined) updateData.clientName = client
    if (status !== undefined) updateData.status = status
    if (templateId !== undefined) {
      if (templateId) {
        // Validate template exists
        const tmpl = await fastify.prisma.reportTemplate.findUnique({
          where: { id: templateId }
        })
        if (!tmpl) {
          return reply.status(400).send({ error: 'Selected template not found' })
        }
      }
      updateData.templateId = templateId || null
    }
    if (fields !== undefined) {
      if (!Array.isArray(fields)) {
        return reply.status(400).send({ error: 'Fields must be an array' })
      }
      for (const f of fields) {
        if (!f.name || !f.name.trim()) {
          return reply.status(400).send({ error: 'Each field must have a name' })
        }
      }
      const fieldNames = fields.map(f => f.name.toLowerCase().trim())
      if (new Set(fieldNames).size !== fieldNames.length) {
        return reply.status(400).send({ error: 'Field names must be unique' })
      }

      // Preserve existing metadata (like findingFields) when updating fields
      let existingMetadata = {}
      try { existingMetadata = JSON.parse(existing.metadata) } catch {}
      updateData.metadata = JSON.stringify({ ...existingMetadata, fields })
    }

    const report = await fastify.prisma.report.update({
      where: { id: request.params.id },
      data: updateData
    })

    // Log activity for structural changes only
    if (title !== undefined && title !== existing.title) {
      logActivity(fastify.prisma, { reportId: request.params.id, actorId: request.user.id, action: 'report.renamed', targetType: 'report', targetName: title, meta: { oldName: existing.title } })
    }
    if (status !== undefined && status !== existing.status) {
      logActivity(fastify.prisma, { reportId: request.params.id, actorId: request.user.id, action: 'report.status_changed', targetType: 'report', meta: { from: existing.status, to: status } })
    }

    return {
      id: report.id,
      title: report.title,
      client: report.clientName,
      status: report.status,
      templateId: report.templateId,
      updatedAt: report.updatedAt
    }
  })

  // DELETE /api/reports/:id - Delete a report
  fastify.delete('/:id', { preHandler: requireAssignment }, async (request, reply) => {
    const existing = await fastify.prisma.report.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Editors can only delete their own reports
    if (request.user.role === 'editor' && existing.createdBy !== request.user.id) {
      return reply.status(403).send({ error: 'Forbidden - you can only delete your own reports' })
    }

    // Delete report (sections and findings cascade automatically)
    await fastify.prisma.report.delete({
      where: { id: request.params.id }
    })

    // Delete uploaded files in background
    deleteReportUploads(request.params.id)

    return { success: true }
  })

}
