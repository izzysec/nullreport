import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateAI } from '../../src/services/ai.js'

afterEach(() => vi.restoreAllMocks())

function mockFetch(body) {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function signalOf(fetchMock) {
  return fetchMock.mock.calls[0][1].signal
}

describe('generateAI bounds every provider call with an abort signal', () => {
  it('ollama', async () => {
    const fetchMock = mockFetch({ message: { content: 'hi' } })
    await generateAI({ provider: 'ollama', ollamaUrl: 'http://x:1', ollamaModel: 'm' }, 'sys', 'usr')
    expect(signalOf(fetchMock)).toBeInstanceOf(AbortSignal)
  })

  it('openai', async () => {
    const fetchMock = mockFetch({ choices: [{ message: { content: 'hi' } }] })
    await generateAI({ provider: 'openai', openaiKey: 'k', openaiModel: 'm' }, 'sys', 'usr')
    expect(signalOf(fetchMock)).toBeInstanceOf(AbortSignal)
  })

  it('anthropic', async () => {
    const fetchMock = mockFetch({ content: [{ text: 'hi' }] })
    await generateAI({ provider: 'anthropic', anthropicKey: 'k', anthropicModel: 'm' }, 'sys', 'usr')
    expect(signalOf(fetchMock)).toBeInstanceOf(AbortSignal)
  })

  it('gemini', async () => {
    const fetchMock = mockFetch({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] })
    await generateAI({ provider: 'gemini', geminiKey: 'k', geminiModel: 'm' }, 'sys', 'usr')
    expect(signalOf(fetchMock)).toBeInstanceOf(AbortSignal)
  })
})
