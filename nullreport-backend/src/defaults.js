// Default finding fields for new users
export const DEFAULT_FINDING_FIELDS = [
  { key: 'description', label: 'Description', order: 0 },
  { key: 'details', label: 'Details', order: 1 },
  { key: 'impact', label: 'Impact', order: 2 },
  { key: 'remediation', label: 'Remediation', order: 3 },
]

// Default sections for new reports
export const DEFAULT_SECTIONS = [
  { label: 'Executive Summary', order: 0 },
  { label: 'Scope', order: 1 },
  { label: 'Methodology', order: 2 },
  { label: 'Findings Summary', order: 3 },
  { label: 'Recommendations', order: 4 },
]

// Default metadata fields for new reports
export const DEFAULT_METADATA_FIELDS = [
  { name: 'Assessment Date', type: 'date', order: 0 },
  { name: 'Report Version', type: 'text', order: 1 },
  { name: 'Assessor', type: 'text', order: 2 },
]

// Default severity colors
export const DEFAULT_SEVERITY_COLORS = [
  { key: 'critical', label: 'Critical', color: '#EF4444', order: 0 },
  { key: 'high', label: 'High', color: '#F97316', order: 1 },
  { key: 'medium', label: 'Medium', color: '#EAB308', order: 2 },
  { key: 'low', label: 'Low', color: '#22C55E', order: 3 },
  { key: 'info', label: 'Info', color: '#3B82F6', order: 4 },
]

// Default report statuses
export const DEFAULT_REPORT_STATUSES = [
  { key: 'draft', label: 'Draft', color: '#8B5CF6', order: 0 },
  { key: 'review', label: 'In Review', color: '#F59E0B', order: 1 },
  { key: 'complete', label: 'Complete', color: '#10B981', order: 2 },
]

// Default AI configuration
export const DEFAULT_AI_CONFIG = {
  // Default to no AI so a fresh install doesn't pre-select an Ollama that isn't
  // running (which surfaces a confusing "fetch failed"). Default to Ollama ONLY
  // when it's actually bundled — the bundled-Ollama compose override sets
  // OLLAMA_URL, which is our signal that a local Ollama is present.
  provider: process.env.OLLAMA_URL ? 'ollama' : 'off',
  // host.docker.internal reaches a host install; the bundled-Ollama compose
  // override sets OLLAMA_URL=http://ollama:11434 to point at the service.
  ollamaUrl: process.env.OLLAMA_URL || 'http://host.docker.internal:11434',
  ollamaModel: 'qwen3',
  openaiKey: '',
  openaiModel: 'gpt-4o',
  anthropicKey: '',
  anthropicModel: 'claude-sonnet-4-5-20250929',
  geminiKey: '',
  geminiModel: 'gemini-2.0-flash',
  systemPrompt: '',
}

export const DEFAULT_SYSTEM_PROMPT = `You are a senior penetration testing report writer with extensive experience in cybersecurity assessments. You write clear, professional, and technically accurate content for penetration testing reports.

Your writing style:
- Professional and objective tone
- Technically precise but accessible to both technical and non-technical readers
- Uses specific details and avoids vague generalizations
- Follows industry standards (OWASP, NIST, PTES)`
