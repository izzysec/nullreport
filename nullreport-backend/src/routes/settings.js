import { authenticate } from '../middleware/auth.js'
import { DEFAULT_FINDING_FIELDS, DEFAULT_SECTIONS, DEFAULT_METADATA_FIELDS, DEFAULT_REPORT_STATUSES, DEFAULT_SEVERITY_COLORS, DEFAULT_AI_CONFIG } from '../defaults.js'
import { encrypt, decrypt } from '../utils/crypto.js'

const KEY_FIELDS = ['openaiKey', 'anthropicKey', 'geminiKey']

function maskKey(value) {
  if (!value) return ''
  const last4 = value.slice(-4)
  return `\u2022\u2022\u2022\u2022${last4}`
}

export default async function settingsRoutes(fastify) {

  // Parse user settings with defaults, decrypting API keys
  function parseSettings(settingsStr) {
    let settings = {}
    try { settings = JSON.parse(settingsStr) } catch {}
    const aiConfig = { ...DEFAULT_AI_CONFIG, ...settings.aiConfig }
    // Decrypt API keys
    for (const field of KEY_FIELDS) {
      if (aiConfig[field]) {
        try { aiConfig[field] = decrypt(aiConfig[field]) } catch {}
      }
    }
    return {
      findingFields: settings.findingFields || DEFAULT_FINDING_FIELDS,
      defaultSections: settings.defaultSections || DEFAULT_SECTIONS,
      defaultMetadataFields: settings.defaultMetadataFields || DEFAULT_METADATA_FIELDS,
      reportStatuses: settings.reportStatuses || DEFAULT_REPORT_STATUSES,
      severityColors: settings.severityColors || DEFAULT_SEVERITY_COLORS,
      // Client roster — lets a client exist (and be picked on new reports)
      // before any report uses it. Reports still store the name as a string.
      clients: Array.isArray(settings.clients) ? settings.clients : [],
      aiConfig,
    }
  }

  // GET /api/settings - Get current user settings
  fastify.get('/', { preHandler: authenticate }, async (request) => {
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true }
    })

    const settings = parseSettings(user.settings)
    // Mask API keys — never send raw keys to frontend
    for (const field of KEY_FIELDS) {
      settings.aiConfig[field] = maskKey(settings.aiConfig[field])
    }
    return settings
  })

  // PUT /api/settings - Update user settings
  fastify.put('/', { preHandler: authenticate }, async (request, reply) => {
    const { findingFields, defaultSections, defaultMetadataFields, reportStatuses, severityColors, aiConfig, clients } = request.body

    // Validate clients roster if provided (array of non-empty strings)
    if (clients !== undefined) {
      if (!Array.isArray(clients) || clients.some(c => typeof c !== 'string')) {
        return reply.status(400).send({ error: 'clients must be an array of strings' })
      }
    }

    // Validate findingFields if provided
    if (findingFields !== undefined) {
      if (!Array.isArray(findingFields)) {
        return reply.status(400).send({ error: 'findingFields must be an array' })
      }

      for (const field of findingFields) {
        if (!field.key || typeof field.key !== 'string') {
          return reply.status(400).send({ error: 'Each field must have a string "key"' })
        }
        if (!field.label || typeof field.label !== 'string') {
          return reply.status(400).send({ error: 'Each field must have a string "label"' })
        }
        if (typeof field.order !== 'number') {
          return reply.status(400).send({ error: 'Each field must have a numeric "order"' })
        }
        if (field.aiPrompt !== undefined && typeof field.aiPrompt !== 'string') {
          return reply.status(400).send({ error: 'Field "aiPrompt" must be a string' })
        }
      }

      // Check for duplicate keys
      const keys = findingFields.map(f => f.key)
      if (new Set(keys).size !== keys.length) {
        return reply.status(400).send({ error: 'Field keys must be unique' })
      }

      // Check for duplicate labels
      const labels = findingFields.map(f => f.label.toLowerCase().trim())
      if (new Set(labels).size !== labels.length) {
        return reply.status(400).send({ error: 'Field labels must be unique' })
      }
    }

    // Validate defaultSections if provided
    if (defaultSections !== undefined) {
      if (!Array.isArray(defaultSections)) {
        return reply.status(400).send({ error: 'defaultSections must be an array' })
      }

      for (const section of defaultSections) {
        if (!section.label || typeof section.label !== 'string') {
          return reply.status(400).send({ error: 'Each section must have a string "label"' })
        }
        if (typeof section.order !== 'number') {
          return reply.status(400).send({ error: 'Each section must have a numeric "order"' })
        }
        if (section.defaultContent !== undefined && typeof section.defaultContent !== 'string') {
          return reply.status(400).send({ error: 'Section "defaultContent" must be a string' })
        }
        if (section.aiPrompt !== undefined && typeof section.aiPrompt !== 'string') {
          return reply.status(400).send({ error: 'Section "aiPrompt" must be a string' })
        }
      }

      // Check for duplicate section names
      const sectionLabels = defaultSections.map(s => s.label.toLowerCase().trim())
      if (new Set(sectionLabels).size !== sectionLabels.length) {
        return reply.status(400).send({ error: 'Section names must be unique' })
      }
    }

    // Validate defaultMetadataFields if provided
    if (defaultMetadataFields !== undefined) {
      if (!Array.isArray(defaultMetadataFields)) {
        return reply.status(400).send({ error: 'defaultMetadataFields must be an array' })
      }

      for (const field of defaultMetadataFields) {
        if (!field.name || typeof field.name !== 'string') {
          return reply.status(400).send({ error: 'Each metadata field must have a string "name"' })
        }
        if (!field.type || !['text', 'date'].includes(field.type)) {
          return reply.status(400).send({ error: 'Each metadata field must have type "text" or "date"' })
        }
        if (typeof field.order !== 'number') {
          return reply.status(400).send({ error: 'Each metadata field must have a numeric "order"' })
        }
      }

      // Check for duplicate metadata field names
      const metaNames = defaultMetadataFields.map(f => f.name.toLowerCase().trim())
      if (new Set(metaNames).size !== metaNames.length) {
        return reply.status(400).send({ error: 'Metadata field names must be unique' })
      }
    }

    // Validate reportStatuses if provided
    if (reportStatuses !== undefined) {
      if (!Array.isArray(reportStatuses)) {
        return reply.status(400).send({ error: 'reportStatuses must be an array' })
      }

      for (const status of reportStatuses) {
        if (!status.key || typeof status.key !== 'string') {
          return reply.status(400).send({ error: 'Each status must have a string "key"' })
        }
        if (!status.label || typeof status.label !== 'string') {
          return reply.status(400).send({ error: 'Each status must have a string "label"' })
        }
        if (!status.color || typeof status.color !== 'string') {
          return reply.status(400).send({ error: 'Each status must have a string "color"' })
        }
        if (typeof status.order !== 'number') {
          return reply.status(400).send({ error: 'Each status must have a numeric "order"' })
        }
      }

      // Check for duplicate keys
      const keys = reportStatuses.map(s => s.key)
      if (new Set(keys).size !== keys.length) {
        return reply.status(400).send({ error: 'Status keys must be unique' })
      }
    }

    // Validate severityColors if provided
    if (severityColors !== undefined) {
      if (!Array.isArray(severityColors)) {
        return reply.status(400).send({ error: 'severityColors must be an array' })
      }

      for (const sev of severityColors) {
        if (!sev.key || typeof sev.key !== 'string') {
          return reply.status(400).send({ error: 'Each severity must have a string "key"' })
        }
        if (!sev.label || typeof sev.label !== 'string') {
          return reply.status(400).send({ error: 'Each severity must have a string "label"' })
        }
        if (!sev.color || typeof sev.color !== 'string') {
          return reply.status(400).send({ error: 'Each severity must have a string "color"' })
        }
        if (typeof sev.order !== 'number') {
          return reply.status(400).send({ error: 'Each severity must have a numeric "order"' })
        }
      }

      const keys = severityColors.map(s => s.key)
      if (new Set(keys).size !== keys.length) {
        return reply.status(400).send({ error: 'Severity keys must be unique' })
      }
    }

    // Validate aiConfig if provided
    if (aiConfig !== undefined) {
      if (typeof aiConfig !== 'object' || Array.isArray(aiConfig)) {
        return reply.status(400).send({ error: 'aiConfig must be an object' })
      }
      const validProviders = ['off', 'ollama', 'openai', 'anthropic', 'gemini']
      if (aiConfig.provider && !validProviders.includes(aiConfig.provider)) {
        return reply.status(400).send({ error: `Invalid provider. Must be one of: ${validProviders.join(', ')}` })
      }
      const stringFields = ['ollamaUrl', 'ollamaModel', 'openaiKey', 'openaiModel', 'anthropicKey', 'anthropicModel', 'geminiKey', 'geminiModel', 'systemPrompt']
      for (const field of stringFields) {
        if (aiConfig[field] !== undefined && typeof aiConfig[field] !== 'string') {
          return reply.status(400).send({ error: `aiConfig.${field} must be a string` })
        }
      }
    }

    // Get current settings and merge
    const user = await fastify.prisma.user.findUnique({
      where: { id: request.user.id },
      select: { settings: true }
    })

    // Parse raw settings to get encrypted values from DB
    let rawSettings = {}
    try { rawSettings = JSON.parse(user.settings) } catch {}
    const rawAiConfig = rawSettings.aiConfig || {}

    const current = parseSettings(user.settings)

    // parseSettings DECRYPTS the API keys into plaintext for use. Re-seat the
    // stored ciphertext as the baseline so a partial update that doesn't touch
    // aiConfig re-persists the encrypted value, not the decrypted one (which
    // would silently strip at-rest encryption). The aiConfig block below
    // re-encrypts any key that IS being changed.
    for (const field of KEY_FIELDS) {
      current.aiConfig[field] = rawAiConfig[field] || ''
    }

    if (findingFields !== undefined) current.findingFields = findingFields
    if (defaultSections !== undefined) current.defaultSections = defaultSections
    if (defaultMetadataFields !== undefined) current.defaultMetadataFields = defaultMetadataFields
    if (reportStatuses !== undefined) current.reportStatuses = reportStatuses
    if (severityColors !== undefined) current.severityColors = severityColors
    if (clients !== undefined) {
      // Normalize: trim, drop blanks, de-dupe (case-insensitive, keep first).
      const seen = new Set()
      current.clients = clients.map(c => c.trim()).filter(c => {
        const k = c.toLowerCase()
        if (!c || seen.has(k)) return false
        seen.add(k); return true
      })
    }
    if (aiConfig !== undefined) {
      current.aiConfig = { ...current.aiConfig, ...aiConfig }

      // Handle API key encryption. Keys are removed only deliberately
      // (via removeAiKeys) — never by an empty value, so a blank field can't
      // accidentally wipe a saved key.
      const removeAiKeys = Array.isArray(request.body.removeAiKeys) ? request.body.removeAiKeys : []
      for (const field of KEY_FIELDS) {
        if (removeAiKeys.includes(field)) { current.aiConfig[field] = ''; continue }
        const incoming = aiConfig[field]
        if (incoming === undefined) continue

        if (incoming.startsWith('\u2022\u2022\u2022\u2022')) {
          // Masked value — keep existing encrypted value from raw DB
          current.aiConfig[field] = rawAiConfig[field] || ''
        } else if (incoming === '') {
          // Empty — keep the existing key (removal is explicit, via removeAiKeys)
          current.aiConfig[field] = rawAiConfig[field] || ''
        } else {
          // New key — encrypt it
          current.aiConfig[field] = encrypt(incoming)
        }
      }
    }

    await fastify.prisma.user.update({
      where: { id: request.user.id },
      data: { settings: JSON.stringify(current) }
    })

    // Return with masked keys
    const response = { ...current }
    for (const field of KEY_FIELDS) {
      response.aiConfig[field] = maskKey(decrypt(current.aiConfig[field] || ''))
    }
    return response
  })
}
