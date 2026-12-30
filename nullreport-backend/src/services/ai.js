import { assertSafeOllamaUrl } from '../lib/ollamaUrlGuard.js'

// Upper bound for a single generation request. A hung or very slow upstream
// (local Ollama, or a flaky provider) would otherwise tie up the connection
// indefinitely. The model-list fetches already bound themselves; this covers
// the generate path too.
const GENERATE_TIMEOUT_MS = 120000

export async function generateAI(aiConfig, systemPrompt, userPrompt) {
  switch (aiConfig.provider) {
    case 'ollama':
      return callOllama(aiConfig, systemPrompt, userPrompt)
    case 'openai':
      return callOpenAI(aiConfig, systemPrompt, userPrompt)
    case 'anthropic':
      return callAnthropic(aiConfig, systemPrompt, userPrompt)
    case 'gemini':
      return callGemini(aiConfig, systemPrompt, userPrompt)
    default:
      throw new Error(`Unknown AI provider: ${aiConfig.provider}`)
  }
}

async function callOllama(config, systemPrompt, userPrompt) {
  const url = (config.ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '')
  assertSafeOllamaUrl(url)
  const res = await fetch(`${url}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.ollamaModel || 'qwen3',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      stream: false,
    }),
    signal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Ollama error (${res.status}): ${text || 'Failed to connect'}`)
  }

  const data = await res.json()
  return stripThinkingTags(data.message?.content || '')
}

async function callOpenAI(config, systemPrompt, userPrompt) {
  if (!config.openaiKey) throw new Error('OpenAI API key not configured')

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.openaiKey}`,
    },
    body: JSON.stringify({
      model: config.openaiModel || 'gpt-4o',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(`OpenAI error (${res.status}): ${data.error?.message || 'Request failed'}`)
  }

  const data = await res.json()
  return data.choices?.[0]?.message?.content || ''
}

async function callAnthropic(config, systemPrompt, userPrompt) {
  if (!config.anthropicKey) throw new Error('Anthropic API key not configured')

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.anthropicKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.anthropicModel || 'claude-sonnet-4-5-20250929',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [
        { role: 'user', content: userPrompt },
      ],
    }),
    signal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(`Anthropic error (${res.status}): ${data.error?.message || 'Request failed'}`)
  }

  const data = await res.json()
  return data.content?.[0]?.text || ''
}

async function callGemini(config, systemPrompt, userPrompt) {
  if (!config.geminiKey) throw new Error('Gemini API key not configured')

  const model = config.geminiModel || 'gemini-2.0-flash'
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.geminiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [
        { role: 'user', parts: [{ text: userPrompt }] },
      ],
    }),
    signal: AbortSignal.timeout(GENERATE_TIMEOUT_MS),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(`Gemini error (${res.status}): ${data.error?.message || 'Request failed'}`)
  }

  const data = await res.json()
  return data.candidates?.[0]?.content?.parts?.[0]?.text || ''
}

export async function fetchModels(aiConfig) {
  switch (aiConfig.provider) {
    case 'ollama':
      return fetchOllamaModels(aiConfig)
    case 'openai':
      return fetchOpenAIModels(aiConfig)
    case 'anthropic':
      return fetchAnthropicModels(aiConfig)
    case 'gemini':
      return fetchGeminiModels(aiConfig)
    default:
      return []
  }
}

async function fetchOllamaModels(config) {
  const url = (config.ollamaUrl || 'http://localhost:11434').replace(/\/+$/, '')
  assertSafeOllamaUrl(url)
  const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Ollama error (${res.status})`)
  const data = await res.json()
  return (data.models || []).map(m => ({ id: m.name, name: m.name }))
}

async function fetchOpenAIModels(config) {
  if (!config.openaiKey) throw new Error('OpenAI API key not configured')
  const res = await fetch('https://api.openai.com/v1/models', {
    headers: { 'Authorization': `Bearer ${config.openaiKey}` },
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'Invalid OpenAI API key' : `OpenAI error (${res.status})`)
  const data = await res.json()
  return (data.data || [])
    .filter(m => /^(gpt-|o\d|chatgpt-)/.test(m.id))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(m => ({ id: m.id, name: m.id }))
}

async function fetchAnthropicModels(config) {
  if (!config.anthropicKey) throw new Error('Anthropic API key not configured')
  const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
    headers: { 'x-api-key': config.anthropicKey, 'anthropic-version': '2023-06-01' },
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'Invalid Anthropic API key' : `Anthropic error (${res.status})`)
  const data = await res.json()
  return (data.data || []).map(m => ({ id: m.id, name: m.display_name || m.id }))
}

async function fetchGeminiModels(config) {
  if (!config.geminiKey) throw new Error('Gemini API key not configured')
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${config.geminiKey}`, {
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'Invalid Gemini API key' : `Gemini error (${res.status})`)
  const data = await res.json()
  return (data.models || [])
    .filter(m => m.supportedGenerationMethods?.includes('generateContent'))
    .map(m => ({
      id: m.name.replace('models/', ''),
      name: m.displayName || m.name.replace('models/', ''),
    }))
}

function stripThinkingTags(text) {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
}
