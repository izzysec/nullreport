import { DEFAULT_SYSTEM_PROMPT } from '../defaults.js'

const HTML_INSTRUCTION = `

Output format (mandatory):
- Output well-structured HTML using <p>, <ul>, <ol>, <li>, <strong>, <code> tags
- Never use markdown — only HTML
- Do not wrap output in code fences or backticks`

function buildSystemPrompt(custom) {
  return (custom || DEFAULT_SYSTEM_PROMPT) + HTML_INSTRUCTION
}

/**
 * Strip HTML tags and truncate to keep context compact
 */
function stripHtml(html, maxLen = 300) {
  if (!html) return ''
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return text.length > maxLen ? text.slice(0, maxLen) + '...' : text
}

/**
 * Build a compact findings summary string for context
 */
function buildFindingsSummary(findings) {
  if (!findings || findings.length === 0) return ''
  const lines = findings.map((f, i) =>
    `${i + 1}. ${f.title} (${f.severity}${f.cvssScore ? `, CVSS ${f.cvssScore}` : ''})`
  )
  return lines.join('\n')
}

/**
 * Build a compact sections overview for context
 */
function buildSectionsOverview(sections) {
  if (!sections || sections.length === 0) return ''
  const filled = sections.filter(s => s.content)
  if (filled.length === 0) return ''
  return filled.map(s => `- ${s.title}: ${stripHtml(s.content, 200)}`).join('\n')
}

/**
 * Build metadata context string
 */
function buildMetadataContext(metadata) {
  if (!metadata || metadata.length === 0) return ''
  const filled = metadata.filter(f => f.value)
  if (filled.length === 0) return ''
  return filled.map(f => `- ${f.name}: ${f.value}`).join('\n')
}

/**
 * Build context for sibling finding fields (other filled fields on the same finding)
 */
function buildSiblingFields(siblingFields) {
  if (!siblingFields || siblingFields.length === 0) return ''
  const filled = siblingFields.filter(f => f.content)
  if (filled.length === 0) return ''
  return filled.map(f => `--- ${f.label} ---\n${stripHtml(f.content, 400)}`).join('\n\n')
}

export function buildFindingFieldPrompt(context) {
  const {
    fieldKey,
    fieldLabel,
    findingTitle,
    severity,
    cvssScore,
    reportTitle,
    clientName,
    existingContent,
    siblingFields,
    findingsSummary,
    metadata,
    fieldAiPrompt,
    mode = 'generate',
  } = context

  const label = fieldLabel || fieldKey
  const isPolish = mode === 'polish'

  let prompt = isPolish
    ? `Polish the content for the "${label}" field of a penetration testing finding.\n`
    : `Write content for the "${label}" field of a penetration testing finding.\n`

  // Core finding info
  prompt += `\nFinding: ${findingTitle}`
  prompt += `\nSeverity: ${severity}`
  if (cvssScore) prompt += `\nCVSS Score: ${cvssScore}`

  // Report context
  prompt += `\nReport: ${reportTitle || 'Penetration Test Report'}`
  if (clientName) prompt += `\nClient: ${clientName}`

  // Metadata
  const meta = buildMetadataContext(metadata)
  if (meta) {
    prompt += `\n\nReport metadata:\n${meta}`
  }

  // Sibling fields — other filled fields on this finding
  const siblings = buildSiblingFields(siblingFields)
  if (siblings) {
    prompt += `\n\nOther fields already written for this finding:\n${siblings}`
    prompt += `\n\nUse the above context to write consistent, non-repetitive content for "${label}".`
  }

  // Findings summary — other findings in the report
  const summary = buildFindingsSummary(findingsSummary)
  if (summary) {
    prompt += `\n\nAll findings in this report:\n${summary}`
  }

  if (isPolish) {
    // Polish mode: pass raw HTML, preserve structure
    prompt += `\n\nContent to polish (HTML — preserve all tags, images, and structure):\n${existingContent}`
    prompt += `\n\nFix grammar, spelling, and improve clarity. Preserve ALL HTML structure, images, links, and formatting. Only modify the text content. Output HTML only.`
  } else {
    // Generate mode: existing behavior
    if (existingContent) {
      prompt += `\n\nExisting content to improve upon:\n${stripHtml(existingContent, 500)}`
    }

    if (fieldAiPrompt) {
      prompt += `\n\nSpecific instructions for this field:\n${fieldAiPrompt}`
    }

    prompt += `\n\nWrite professional, technically accurate content for the "${label}" field. Be specific to the finding title. Output HTML only.`
  }

  return { system: buildSystemPrompt(context.systemPrompt), user: prompt }
}

export function buildSectionPrompt(context) {
  const {
    sectionTitle,
    reportTitle,
    clientName,
    existingContent,
    metadata,
    findingsSummary,
    sectionsOverview,
    sectionAiPrompt,
    mode = 'generate',
  } = context

  const isPolish = mode === 'polish'

  let prompt = isPolish
    ? `Polish the content for the "${sectionTitle}" section of a penetration testing report.\n`
    : `Write content for the "${sectionTitle}" section of a penetration testing report.\n`

  // Report context
  prompt += `\nReport: ${reportTitle || 'Penetration Test Report'}`
  if (clientName) prompt += `\nClient: ${clientName}`

  // Metadata
  const meta = buildMetadataContext(metadata)
  if (meta) {
    prompt += `\n\nReport metadata:\n${meta}`
  }

  // Findings summary
  const summary = buildFindingsSummary(findingsSummary)
  if (summary) {
    prompt += `\n\nFindings in this report:\n${summary}`
  }

  // Other sections already written
  const overview = buildSectionsOverview(sectionsOverview)
  if (overview) {
    prompt += `\n\nOther sections already written:\n${overview}`
    prompt += `\n\nUse the above context to write consistent, non-repetitive content for "${sectionTitle}".`
  }

  if (isPolish) {
    // Polish mode: pass raw HTML, preserve structure
    prompt += `\n\nContent to polish (HTML — preserve all tags, images, and structure):\n${existingContent}`
    prompt += `\n\nFix grammar, spelling, and improve clarity. Preserve ALL HTML structure, images, links, and formatting. Only modify the text content. Output HTML only.`
  } else {
    // Generate mode: existing behavior
    if (existingContent) {
      prompt += `\n\nExisting content to improve upon:\n${stripHtml(existingContent, 500)}`
    }

    if (sectionAiPrompt) {
      prompt += `\n\nSpecific instructions for this section:\n${sectionAiPrompt}`
    }

    prompt += `\n\nWrite professional content appropriate for the "${sectionTitle}" section. Reference actual findings and data from the context above where relevant. Output HTML only.`
  }

  return { system: buildSystemPrompt(context.systemPrompt), user: prompt }
}
