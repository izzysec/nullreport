import { authenticate } from '../middleware/auth.js'
import { generateAI, fetchModels } from '../services/ai.js'
import { buildFindingFieldPrompt, buildSectionPrompt } from '../services/prompts.js'
import { DEFAULT_AI_CONFIG, DEFAULT_FINDING_FIELDS, DEFAULT_SECTIONS } from '../defaults.js'
import { decrypt } from '../utils/crypto.js'
import { assertSafeOllamaUrl } from '../lib/ollamaUrlGuard.js'

const KEY_FIELDS = ['openaiKey', 'anthropicKey', 'geminiKey']

function getDecryptedAiConfig(settingsStr) {
  let aiConfig = { ...DEFAULT_AI_CONFIG }
  try {
    const settings = JSON.parse(settingsStr)
    if (settings.aiConfig) {
      aiConfig = { ...DEFAULT_AI_CONFIG, ...settings.aiConfig }
    }
  } catch {}
  for (const field of KEY_FIELDS) {
    if (aiConfig[field]) {
      try { aiConfig[field] = decrypt(aiConfig[field]) } catch {}
    }
  }
  return aiConfig
}

function getFindingFields(settingsStr) {
  try {
    const settings = JSON.parse(settingsStr)
    return settings.findingFields || DEFAULT_FINDING_FIELDS
  } catch {
    return DEFAULT_FINDING_FIELDS
  }
}

function getDefaultSections(settingsStr) {
  try {
    const settings = JSON.parse(settingsStr)
    return settings.defaultSections || DEFAULT_SECTIONS
  } catch {
    return DEFAULT_SECTIONS
  }
}

export default async function aiRoutes(fastify) {

  // GET /api/ai/models
  fastify.get('/ai/models', { preHandler: authenticate }, async (request, reply) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true },
    })

    const aiConfig = getDecryptedAiConfig(user.settings)

    try {
      const models = await fetchModels(aiConfig)
      return { models }
    } catch (err) {
      fastify.log.error(err, 'Failed to fetch models')
      return reply.status(502).send({ error: err.message || 'Failed to fetch models' })
    }
  })

  // POST /api/ai/ollama/pull — download an Ollama model, relaying the
  // download progress (NDJSON) so the UI can show a progress bar. No terminal.
  fastify.post('/ai/ollama/pull', { preHandler: authenticate }, async (request, reply) => {
    const model = (request.body?.model || '').trim()
    if (!model) return reply.status(400).send({ error: 'Model name is required' })

    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true },
    })
    const aiConfig = getDecryptedAiConfig(user.settings)
    const url = (aiConfig.ollamaUrl || 'http://host.docker.internal:11434').replace(/\/+$/, '')

    try {
      assertSafeOllamaUrl(url)
    } catch (err) {
      return reply.status(400).send({ error: err.message })
    }

    // If the client cancels / refreshes / navigates away, abort the upstream
    // pull so Ollama stops downloading instead of continuing orphaned.
    const ac = new AbortController()
    request.raw.on('close', () => ac.abort())

    let upstream
    try {
      upstream = await fetch(`${url}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: model, stream: true }),
        signal: ac.signal,
      })
    } catch {
      return reply.status(502).send({ error: `Can't reach Ollama at ${url}. Is it running?` })
    }
    if (!upstream.ok || !upstream.body) {
      return reply.status(502).send({ error: `Ollama error (${upstream.status})` })
    }

    // Take over the response and stream Ollama's progress straight through.
    reply.hijack()
    reply.raw.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' })
    try {
      const reader = upstream.body.getReader()
      const decoder = new TextDecoder()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        reply.raw.write(decoder.decode(value, { stream: true }))
      }
    } catch (err) {
      // AbortError is expected on client disconnect — not a real failure.
      if (err.name !== 'AbortError') fastify.log.error(err, 'Ollama pull stream error')
    } finally {
      reply.raw.end()
    }
  })

  // POST /api/ai/generate
  fastify.post('/ai/generate', { preHandler: authenticate }, async (request, reply) => {
    const { type, reportId, sectionId, findingId, fieldKey, mode = 'generate' } = request.body

    if (!type || !reportId) {
      return reply.status(400).send({ error: 'Missing required fields: type, reportId' })
    }

    if (!['finding-field', 'section'].includes(type)) {
      return reply.status(400).send({ error: 'Invalid type. Must be "finding-field" or "section"' })
    }

    if (!['generate', 'polish'].includes(mode)) {
      return reply.status(400).send({ error: 'Invalid mode. Must be "generate" or "polish"' })
    }

    if (type === 'section' && !sectionId) {
      return reply.status(400).send({ error: 'Missing required field: sectionId' })
    }

    if (type === 'finding-field' && (!findingId || !fieldKey)) {
      return reply.status(400).send({ error: 'Missing required fields: findingId, fieldKey' })
    }

    // Get user settings + AI config
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true },
    })

    const aiConfig = getDecryptedAiConfig(user.settings)

    // Validate provider is configured
    const { provider } = aiConfig
    if (provider === 'off') {
      return reply.status(400).send({ error: 'AI is turned off. Enable a provider in Settings → AI.' })
    }
    if (provider === 'openai' && !aiConfig.openaiKey) {
      return reply.status(400).send({ error: 'OpenAI API key not configured. Go to Settings to add it.' })
    }
    if (provider === 'anthropic' && !aiConfig.anthropicKey) {
      return reply.status(400).send({ error: 'Anthropic API key not configured. Go to Settings to add it.' })
    }
    if (provider === 'gemini' && !aiConfig.geminiKey) {
      return reply.status(400).send({ error: 'Gemini API key not configured. Go to Settings to add it.' })
    }

    // Fetch the full report with all relations
    const report = await fastify.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        sections: { orderBy: { order: 'asc' } },
        findings: { orderBy: { order: 'asc' } },
      },
    })

    if (!report) {
      return reply.status(404).send({ error: 'Report not found' })
    }

    // Parse report metadata
    let metadata = []
    try {
      const parsed = JSON.parse(report.metadata)
      if (Array.isArray(parsed)) metadata = parsed
    } catch {}

    // Build context and prompts
    let prompts
    const findingFields = getFindingFields(user.settings)

    if (type === 'section') {
      const section = report.sections.find(s => s.id === sectionId)
      if (!section) {
        return reply.status(404).send({ error: 'Section not found' })
      }

      // Look up per-section AI prompt from user's default section settings
      const defaultSections = getDefaultSections(user.settings)
      const sectionDef = defaultSections.find(s => s.label.toLowerCase().trim() === section.title.toLowerCase().trim())

      prompts = buildSectionPrompt({
        systemPrompt: aiConfig.systemPrompt,
        sectionTitle: section.title,
        reportTitle: report.title,
        clientName: report.clientName,
        existingContent: section.content || '',
        sectionAiPrompt: sectionDef?.aiPrompt || '',
        mode,
        metadata: metadata.filter(f => f.value).map(f => ({ name: f.name, value: f.value })),
        findingsSummary: report.findings.map(f => ({
          title: f.title,
          severity: f.severity,
          cvssScore: f.cvssScore,
        })),
        sectionsOverview: report.sections
          .filter(s => s.id !== sectionId)
          .map(s => ({ title: s.title, content: s.content })),
      })
    } else {
      const finding = report.findings.find(f => f.id === findingId)
      if (!finding) {
        return reply.status(404).send({ error: 'Finding not found' })
      }

      // Parse finding content JSON to get dynamic field values
      let findingContent = {}
      try { findingContent = JSON.parse(finding.content) } catch {}

      // Build sibling fields from the finding's content
      const siblingFields = findingFields
        .filter(f => f.key !== fieldKey)
        .map(f => ({ label: f.label, content: findingContent[f.key] || '' }))

      const fieldDef = findingFields.find(f => f.key === fieldKey)
      const fieldLabel = fieldDef?.label || fieldKey

      prompts = buildFindingFieldPrompt({
        systemPrompt: aiConfig.systemPrompt,
        fieldKey,
        fieldLabel,
        fieldAiPrompt: fieldDef?.aiPrompt || '',
        findingTitle: finding.title,
        severity: finding.severity,
        cvssScore: finding.cvssScore,
        reportTitle: report.title,
        clientName: report.clientName,
        existingContent: findingContent[fieldKey] || '',
        siblingFields,
        mode,
        metadata: metadata.filter(f => f.value).map(f => ({ name: f.name, value: f.value })),
        findingsSummary: report.findings.map(f => ({
          title: f.title,
          severity: f.severity,
          cvssScore: f.cvssScore,
        })),
      })
    }

    try {
      const content = await generateAI(aiConfig, prompts.system, prompts.user)
      return { content }
    } catch (err) {
      fastify.log.error(err, 'AI generation failed')
      return reply.status(502).send({ error: err.message || 'AI generation failed' })
    }
  })
}
