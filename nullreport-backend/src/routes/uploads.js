import { authenticate, requireReportAssignment } from '../middleware/auth.js'
import { randomUUID } from 'crypto'
import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// Image uploads live under DATA_DIR so they survive container restarts.
// Same convention as TEMPLATES_DIR in reportTemplates.js / export.js.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data')
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')
const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp']

// Ensure uploads directory exists
async function ensureDir(dir) {
  try {
    await fs.mkdir(dir, { recursive: true })
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
}

// Get file extension from mimetype
function getExtension(mimetype) {
  const map = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp'
  }
  return map[mimetype] || '.png'
}

// Cleanup orphaned images (called after save, non-blocking)
export async function cleanupOrphanedImages(reportId, contentArray) {
  try {
    const reportDir = path.join(UPLOADS_DIR, reportId)

    // Check if directory exists
    try {
      await fs.access(reportDir)
    } catch {
      return // No uploads directory for this report
    }

    // Extract all image URLs from content
    const usedFiles = new Set()
    contentArray.forEach(content => {
      const matches = content.match(/\/api\/uploads\/[^"'\s)]+/g) || []
      matches.forEach(url => {
        const filename = url.split('/').pop()
        usedFiles.add(filename)
      })
    })

    // List files on disk
    const filesOnDisk = await fs.readdir(reportDir)

    // Delete orphans (skip recently created files to avoid race with debounced saves)
    const now = Date.now()
    for (const file of filesOnDisk) {
      if (!usedFiles.has(file)) {
        const filePath = path.join(reportDir, file)
        const stat = await fs.stat(filePath)
        if (now - stat.mtimeMs > 60_000) {
          await fs.unlink(filePath)
        }
      }
    }
  } catch (err) {
    console.error('Cleanup orphaned images error:', err)
  }
}

// Delete all uploads for a report (called on report delete)
export async function deleteReportUploads(reportId) {
  try {
    const reportDir = path.join(UPLOADS_DIR, reportId)
    await fs.rm(reportDir, { recursive: true, force: true })
  } catch (err) {
    console.error('Delete report uploads error:', err)
  }
}

// Resolve reportId + filename inside UPLOADS_DIR, or null if the result escapes
// it (path traversal). BOTH segments are attacker-controlled — reportId was
// previously used unchecked — so confine the fully-resolved path the same way
// export.js does, rather than only screening the filename.
function safeUploadPath(reportId, filename) {
  const root = path.resolve(UPLOADS_DIR)
  const resolved = path.resolve(root, reportId, filename)
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null
  return resolved
}

export default async function uploadsRoutes(fastify) {
  const requireAssignment = requireReportAssignment(fastify)

  // POST /api/uploads/:reportId - Upload an image
  fastify.post('/:reportId', { preHandler: requireAssignment }, async (request, reply) => {
    const { reportId } = request.params

    // Verify report exists
    const report = await fastify.prisma.report.findUnique({ where: { id: reportId } })
    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Get uploaded file
    const data = await request.file()

    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' })
    }

    // Check file type
    if (!ALLOWED_TYPES.includes(data.mimetype)) {
      return reply.status(400).send({ error: 'Invalid file type. Allowed: png, jpg, gif, webp' })
    }

    // Read file into buffer (also enforces size limit via fastify config)
    const buffer = await data.toBuffer()

    if (buffer.length > MAX_FILE_SIZE) {
      return reply.status(400).send({ error: 'File too large. Max 5MB' })
    }

    // Generate unique filename
    const ext = getExtension(data.mimetype)
    const filename = `${randomUUID()}${ext}`

    // Ensure directory exists
    const reportDir = path.join(UPLOADS_DIR, reportId)
    await ensureDir(reportDir)

    // Save file
    const filePath = path.join(reportDir, filename)
    await fs.writeFile(filePath, buffer)

    // Return URL
    return {
      url: `/api/uploads/${reportId}/${filename}`
    }
  })

  // GET /api/uploads/:reportId/:filename - Serve an image. Requires a logged-in
  // session: browsers send the session cookie automatically on same-origin <img>
  // requests, so in-app rendering is unaffected, and DOCX export reads files
  // straight off disk rather than through this route.
  fastify.get('/:reportId/:filename', { preHandler: authenticate }, async (request, reply) => {
    const { reportId, filename } = request.params

    // Confine to UPLOADS_DIR — guards both reportId and filename against traversal.
    const filePath = safeUploadPath(reportId, filename)
    if (!filePath) {
      return reply.status(400).send({ error: 'Invalid path' })
    }

    try {
      const file = await fs.readFile(filePath)

      // Set content type based on extension
      const ext = path.extname(filename).toLowerCase()
      const contentTypes = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.webp': 'image/webp'
      }

      reply.header('Content-Type', contentTypes[ext] || 'application/octet-stream')
      reply.header('Cache-Control', 'public, max-age=31536000') // Cache for 1 year (immutable UUIDs)
      return reply.send(file)
    } catch (err) {
      return reply.status(404).send({ error: 'File not found' })
    }
  })

  // DELETE /api/uploads/:reportId/:filename - Delete an image
  fastify.delete('/:reportId/:filename', { preHandler: requireAssignment }, async (request, reply) => {
    const { reportId, filename } = request.params

    // Confine to UPLOADS_DIR — guards both reportId and filename against traversal.
    const filePath = safeUploadPath(reportId, filename)
    if (!filePath) {
      return reply.status(400).send({ error: 'Invalid path' })
    }

    try {
      await fs.unlink(filePath)
      return { success: true }
    } catch (err) {
      if (err.code === 'ENOENT') {
        return reply.status(404).send({ error: 'File not found' })
      }
      throw err
    }
  })
}
