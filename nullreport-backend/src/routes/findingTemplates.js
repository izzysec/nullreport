import { authenticate, requireRole } from '../middleware/auth.js'
import { sanitizeFieldMap } from '../lib/sanitizeRichText.js'

export default async function findingTemplatesRoutes(fastify) {

  // Transform DB template to API response
  function transformTemplate(t) {
    let content = {}
    try {
      content = JSON.parse(t.content)
    } catch (e) {
      content = {}
    }

    return {
      id: t.id,
      title: t.title,
      category: t.category,
      description: t.description,
      content,
      createdBy: t.createdBy,
      createdByName: t.user?.name,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt
    }
  }

  // GET /api/templates/findings - List all finding templates (cursor-paginated, filterable, sortable)
  fastify.get('/', { preHandler: authenticate }, async (request) => {
    const { cursor, category, sortBy } = request.query
    const limit = Math.max(1, Math.min(100, parseInt(request.query.limit, 10) || 20))

    // Build where clause
    const where = {}
    if (category) where.category = category

    // Build orderBy with id tiebreaker for deterministic cursor pagination
    let orderBy
    if (sortBy === 'title') {
      orderBy = [{ title: 'asc' }, { id: 'asc' }]
    } else {
      orderBy = [{ updatedAt: 'desc' }, { id: 'desc' }]
    }

    const queryArgs = {
      where,
      include: { user: { select: { name: true } } },
      orderBy,
      take: limit + 1
    }

    if (cursor) {
      queryArgs.cursor = { id: cursor }
      queryArgs.skip = 1
    }

    const templates = await fastify.prisma.findingTemplate.findMany(queryArgs)

    let nextCursor = null
    if (templates.length > limit) {
      templates.pop()
      nextCursor = templates[templates.length - 1].id
    }

    return { data: templates.map(transformTemplate), nextCursor }
  })

  // POST /api/templates/findings - Create a new finding template
  fastify.post('/', { preHandler: requireRole('admin', 'editor') }, async (request, reply) => {
    const { title, category, description, content } = request.body

    if (!title) {
      return reply.status(400).send({ error: 'Title required' })
    }

    if (!category) {
      return reply.status(400).send({ error: 'Category required' })
    }

    const template = await fastify.prisma.findingTemplate.create({
      data: {
        title,
        category,
        description: description || '',
        content: JSON.stringify(sanitizeFieldMap(content || {})),
        createdBy: request.user.id
      }
    })

    return transformTemplate(template)
  })

  // GET /api/templates/findings/:id - Get a single finding template
  fastify.get('/:id', { preHandler: authenticate }, async (request, reply) => {
    const template = await fastify.prisma.findingTemplate.findUnique({
      where: { id: request.params.id }
    })

    if (!template) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    return transformTemplate(template)
  })

  // PUT /api/templates/findings/:id - Update a finding template
  fastify.put('/:id', { preHandler: requireRole('admin', 'editor') }, async (request, reply) => {
    const { title, category, description, content } = request.body

    const existing = await fastify.prisma.findingTemplate.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    // Admin can edit any; otherwise owner-only
    if (request.user.role !== 'admin' && existing.createdBy !== request.user.id) {
      return reply.status(403).send({ error: 'Forbidden - you can only edit your own templates' })
    }

    // Build update data
    const updateData = {}
    if (title !== undefined) updateData.title = title
    if (category !== undefined) updateData.category = category
    if (description !== undefined) updateData.description = description
    if (content !== undefined) updateData.content = JSON.stringify(sanitizeFieldMap(content))

    const template = await fastify.prisma.findingTemplate.update({
      where: { id: request.params.id },
      data: updateData
    })

    return transformTemplate(template)
  })

  // DELETE /api/templates/findings/:id - Delete a finding template
  fastify.delete('/:id', { preHandler: requireRole('admin', 'editor') }, async (request, reply) => {
    const existing = await fastify.prisma.findingTemplate.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    // Admin can delete any; otherwise owner-only
    if (request.user.role !== 'admin' && existing.createdBy !== request.user.id) {
      return reply.status(403).send({ error: 'Forbidden - you can only delete your own templates' })
    }

    await fastify.prisma.findingTemplate.delete({
      where: { id: request.params.id }
    })

    return { success: true }
  })

  // GET /api/templates/findings/categories - Get unique categories
  fastify.get('/categories/list', { preHandler: authenticate }, async (request) => {
    const templates = await fastify.prisma.findingTemplate.findMany({
      select: { category: true },
      distinct: ['category'],
      orderBy: { category: 'asc' }
    })

    return templates.map(t => t.category)
  })
}
