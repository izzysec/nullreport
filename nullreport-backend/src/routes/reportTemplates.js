import { authenticate, requireRole } from '../middleware/auth.js'
import { randomUUID } from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// Templates live in the data volume so they survive container restarts.
// Defaults to <repo>/data/templates in local dev (same as before the
// DATA_DIR refactor), and /data/templates in Docker.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data')
const TEMPLATES_DIR = path.join(DATA_DIR, 'templates')
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB

// Ensure templates directory exists
async function ensureDir(dir) {
  try {
    await fs.mkdir(dir, { recursive: true })
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
}

export default async function reportTemplatesRoutes(fastify) {

  // GET /api/templates/reports - List all templates (any authenticated user)
  fastify.get('/', { preHandler: authenticate }, async () => {
    // Return every template, oldest first.
    const templates = await fastify.prisma.reportTemplate.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        user: {
          select: { name: true }
        }
      }
    })

    return templates.map(t => ({
      id: t.id,
      title: t.title,
      description: t.description,
      createdBy: t.user.name,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }))
  })

  // POST /api/templates/reports - Upload new template (admin only)
  fastify.post('/', { preHandler: requireRole('admin') }, async (request, reply) => {
    // Per-request limit: the global multipart limit (5MB, sized for images)
    // would otherwise cut templates off below MAX_FILE_SIZE.
    const data = await request.file({ limits: { fileSize: MAX_FILE_SIZE } })

    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' })
    }

    // Check file type
    const validTypes = [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/octet-stream' // Some systems send this for .docx
    ]
    const isDocx = data.filename?.endsWith('.docx')

    if (!validTypes.includes(data.mimetype) && !isDocx) {
      return reply.status(400).send({ error: 'Invalid file type. Only DOCX allowed' })
    }

    // Read file
    const buffer = await data.toBuffer()

    if (buffer.length > MAX_FILE_SIZE) {
      return reply.status(400).send({ error: 'File too large. Max 10MB' })
    }

    // Get title from form fields or filename
    const fields = data.fields
    const title = fields?.title?.value || data.filename?.replace('.docx', '') || 'Untitled Template'
    const description = fields?.description?.value || ''

    // Generate unique filename
    const filename = `${randomUUID()}.docx`

    // Ensure directory exists
    await ensureDir(TEMPLATES_DIR)

    // Save file
    const filePath = path.join(TEMPLATES_DIR, filename)
    await fs.writeFile(filePath, buffer)

    // Create DB record
    const template = await fastify.prisma.reportTemplate.create({
      data: {
        title,
        description,
        filePath: filename,
        createdBy: request.user.id
      }
    })

    return {
      id: template.id,
      title: template.title,
      description: template.description,
      createdAt: template.createdAt
    }
  })

  // GET /api/templates/reports/:id - Get single template info (any authenticated user)
  fastify.get('/:id', { preHandler: authenticate }, async (request, reply) => {
    const template = await fastify.prisma.reportTemplate.findUnique({
      where: { id: request.params.id },
      include: {
        user: {
          select: { name: true }
        }
      }
    })

    if (!template) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    return {
      id: template.id,
      title: template.title,
      description: template.description,
      createdBy: template.user.name,
      createdAt: template.createdAt,
      updatedAt: template.updatedAt
    }
  })

  // GET /api/templates/reports/:id/download - Download template file (any authenticated user)
  fastify.get('/:id/download', { preHandler: authenticate }, async (request, reply) => {
    const template = await fastify.prisma.reportTemplate.findUnique({
      where: { id: request.params.id }
    })

    if (!template) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    const filePath = path.join(TEMPLATES_DIR, template.filePath)

    try {
      const file = await fs.readFile(filePath)
      reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      // HTTP headers must be ASCII. Provide an ASCII fallback for legacy
      // clients and a UTF-8 encoded filename* (RFC 5987) for modern browsers
      // so non-Latin titles (and characters like em-dash) survive the
      // download.
      const asciiName = template.title.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')
      const utf8Name = encodeURIComponent(template.title)
      reply.header(
        'Content-Disposition',
        `attachment; filename="${asciiName}.docx"; filename*=UTF-8''${utf8Name}.docx`
      )
      return reply.send(file)
    } catch (err) {
      return reply.status(404).send({ error: 'Template file not found' })
    }
  })

  // PUT /api/templates/reports/:id - Update template (admin only)
  fastify.put('/:id', { preHandler: requireRole('admin') }, async (request, reply) => {
    const existing = await fastify.prisma.reportTemplate.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    // Check if this is a multipart request (file upload) or JSON
    const contentType = request.headers['content-type'] || ''

    if (contentType.includes('multipart/form-data')) {
      // File upload: replace the template file (same per-request limit as above)
      const data = await request.file({ limits: { fileSize: MAX_FILE_SIZE } })

      if (!data) {
        return reply.status(400).send({ error: 'No file uploaded' })
      }

      const isDocx = data.filename?.endsWith('.docx')
      if (!isDocx) {
        return reply.status(400).send({ error: 'Invalid file type. Only DOCX allowed' })
      }

      const buffer = await data.toBuffer()

      if (buffer.length > MAX_FILE_SIZE) {
        return reply.status(400).send({ error: 'File too large. Max 10MB' })
      }

      // Get fields
      const fields = data.fields
      const title = fields?.title?.value
      const description = fields?.description?.value

      // Delete old file
      try {
        await fs.unlink(path.join(TEMPLATES_DIR, existing.filePath))
      } catch (err) {}

      // Save new file
      const filename = `${randomUUID()}.docx`
      await fs.writeFile(path.join(TEMPLATES_DIR, filename), buffer)

      // Update DB
      const updateData = { filePath: filename }
      if (title !== undefined) updateData.title = title
      if (description !== undefined) updateData.description = description

      const template = await fastify.prisma.reportTemplate.update({
        where: { id: request.params.id },
        data: updateData
      })

      return {
        id: template.id,
        title: template.title,
        description: template.description,
        updatedAt: template.updatedAt
      }
    } else {
      // JSON update - just update metadata
      const { title, description } = request.body

      const updateData = {}
      if (title !== undefined) updateData.title = title
      if (description !== undefined) updateData.description = description

      const template = await fastify.prisma.reportTemplate.update({
        where: { id: request.params.id },
        data: updateData
      })

      return {
        id: template.id,
        title: template.title,
        description: template.description,
        updatedAt: template.updatedAt
      }
    }
  })

  // DELETE /api/templates/reports/:id - Delete template (admin only)
  fastify.delete('/:id', { preHandler: requireRole('admin') }, async (request, reply) => {
    const existing = await fastify.prisma.reportTemplate.findUnique({
      where: { id: request.params.id }
    })

    if (!existing) {
      return reply.status(404).send({ error: 'Template not found' })
    }

    // Delete file
    try {
      await fs.unlink(path.join(TEMPLATES_DIR, existing.filePath))
    } catch (err) {}

    // Delete DB record
    await fastify.prisma.reportTemplate.delete({
      where: { id: request.params.id }
    })

    return { success: true }
  })
}
