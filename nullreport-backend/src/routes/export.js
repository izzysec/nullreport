import { authenticate } from '../middleware/auth.js'
import { DEFAULT_FINDING_FIELDS, DEFAULT_SEVERITY_COLORS } from '../defaults.js'
import { render } from 'nullreport-templater'
import fs from 'fs/promises'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// All persistent data (templates, uploads, image attachments) lives under
// DATA_DIR so it survives container restarts. In dev DATA_DIR is unset and
// we fall back to <backend>/data; in Docker it's /data via the volume mount.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '../../data')
const TEMPLATES_DIR = path.join(DATA_DIR, 'templates')
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')

function toSnakeCase(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

/**
 * Replace image URLs in HTML strings with absolute file paths
 * so the templater can read them from disk.
 *
 * Containment: the regex captures can't contain slashes, but '..' is a legal
 * segment and would climb out of UPLOADS_DIR (e.g. into other files under DATA_DIR).
 * Any URL that doesn't resolve to a path inside UPLOADS_DIR is left as-is;
 * the templater then fails to read it and drops the image placeholder.
 */
export function resolveImageUrls(value, reportId) {
  if (typeof value !== 'string') return value
  const root = path.resolve(UPLOADS_DIR)
  return value.replace(
    /\/api\/uploads\/([^/"]+)\/([^/"]+)/g,
    (match, rId, filename) => {
      const resolved = path.resolve(root, rId, filename)
      if (!resolved.startsWith(root + path.sep)) return match
      return resolved
    }
  )
}

/**
 * Recursively resolve image URLs in all string values of an object
 */
function resolveAllImageUrls(obj, reportId) {
  if (typeof obj === 'string') return resolveImageUrls(obj, reportId)
  if (Array.isArray(obj)) return obj.map(item => resolveAllImageUrls(item, reportId))
  if (obj && typeof obj === 'object') {
    const result = {}
    for (const [key, value] of Object.entries(obj)) {
      result[key] = resolveAllImageUrls(value, reportId)
    }
    return result
  }
  return obj
}

export default async function exportRoutes(fastify) {

  // GET /api/reports/:reportId/export?templateId=xxx
  fastify.get('/:reportId/export', { preHandler: authenticate }, async (request, reply) => {
    const { reportId } = request.params
    const { templateId } = request.query

    // Fetch the report with sections and findings
    const report = await fastify.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        sections: { orderBy: { order: 'asc' } },
        findings: { orderBy: { order: 'asc' } }
      }
    })

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Resolve template: query param > report's saved templateId
    const resolvedTemplateId = templateId || report.templateId
    let template
    if (resolvedTemplateId) {
      template = await fastify.prisma.reportTemplate.findUnique({
        where: { id: resolvedTemplateId }
      })
      if (!template) {
        return reply.status(400).send({ error: 'Template not found. It may have been deleted, so please select a new template in the report editor.' })
      }
    } else {
      return reply.status(400).send({ error: 'No template assigned to this report. Please select a template in the report editor.' })
    }

    // Read template file
    const templatePath = path.join(TEMPLATES_DIR, template.filePath)
    let templateBuffer
    try {
      templateBuffer = await fs.readFile(templatePath)
    } catch (err) {
      return reply.status(404).send({ error: 'Template file not found on disk' })
    }

    // Parse report metadata
    let fields = []
    let findingFields = DEFAULT_FINDING_FIELDS
    try {
      const metadata = JSON.parse(report.metadata)
      fields = metadata.fields || []
      if (metadata.findingFields) findingFields = metadata.findingFields
    } catch {}

    // Severity colours (from the report owner's settings) so templates can show
    // a colour-coded severity via {{severity_badge}} / {{severity_color}}.
    let severityColors = DEFAULT_SEVERITY_COLORS
    try {
      const owner = await fastify.prisma.user.findUnique({
        where: { id: report.createdBy }, select: { settings: true }
      })
      const s = JSON.parse(owner?.settings || '{}')
      if (Array.isArray(s.severityColors) && s.severityColors.length) severityColors = s.severityColors
    } catch {}
    const sevMap = Object.fromEntries(severityColors.map(s => [s.key, s]))

    // Transform sections
    const sections = report.sections.map(s => ({
      title: s.title,
      content: s.content
    }))

    // Transform findings
    const findings = report.findings.map(f => {
      let content = {}
      try { content = JSON.parse(f.content) } catch {}

      // Colour-coded severity: severity_color is the hex, severity_badge is
      // ready-to-use coloured rich text (use it in a cell on its own).
      const sev = sevMap[f.severity]
      const sevLabel = (sev?.label || f.severity || '').toUpperCase()
      const sevColor = sev?.color || ''

      const finding = {
        title: f.title,
        severity: f.severity,
        severity_color: sevColor,
        // Wrapped in <p> so the templater treats it as rich content (only
        // block-level HTML is converted; a bare <span> would be escaped).
        severity_badge: sevColor
          ? `<p><span style="color:${sevColor}"><strong>${sevLabel}</strong></span></p>`
          : `<p><strong>${sevLabel}</strong></p>`,
        cvss_score: f.cvssScore || '',
        cvss_vector: f.cvssVector || '',
      }

      // Add all dynamic finding field values
      for (const ff of findingFields) {
        finding[ff.key] = content[ff.key] || ''
      }

      // Add custom fields as snake_case keys
      const customFields = content.customFields || []
      for (const cf of customFields) {
        finding[toSnakeCase(cf.name)] = cf.value || ''
      }

      return finding
    })

    // Build template data
    const data = {
      // Report basics
      title: report.title,
      client: report.clientName,
      status: report.status,

      // Metadata fields as snake_case keys
      ...Object.fromEntries(
        fields.filter(f => f.name).map(f => [toSnakeCase(f.name), f.value])
      ),

      // Sections as sections.{snake_case_title}
      sections: Object.fromEntries(
        sections.map(s => [toSnakeCase(s.title), s.content])
      ),

      // Also flatten sections as top-level for simpler templates
      ...Object.fromEntries(
        sections.map(s => [`section_${toSnakeCase(s.title)}`, s.content])
      ),

      // Findings array
      findings,

      // Summary counts
      total_findings: findings.length,
      critical_count: findings.filter(f => f.severity === 'critical').length,
      high_count: findings.filter(f => f.severity === 'high').length,
      medium_count: findings.filter(f => f.severity === 'medium').length,
      low_count: findings.filter(f => f.severity === 'low').length,
      info_count: findings.filter(f => f.severity === 'info').length,
    }

    // Resolve image URLs to absolute file paths
    const resolvedData = resolveAllImageUrls(data, reportId)

    // Render the DOCX
    const result = await render(templateBuffer, resolvedData)

    // Sanitize filename for Content-Disposition header
    const safeName = report.title.replace(/[^\w\s.-]/g, '').trim() || 'report'
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    reply.header('Content-Disposition', `attachment; filename="${safeName}.docx"`)
    return reply.send(result)
  })
}
