import { describe, it, expect } from 'vitest'
import { assertSafeOllamaUrl } from '../../src/lib/ollamaUrlGuard.js'

describe('assertSafeOllamaUrl — default (do not block the operator)', () => {
  // Self-hosted: the user owns the box and network. Any reachable address,
  // including link-local/metadata and arbitrary ports, is allowed by default.
  it.each([
    'http://localhost:11434',
    'http://127.0.0.1:11434',
    'http://host.docker.internal:11434',
    'http://192.168.1.50:11434',
    'http://10.0.0.5:8080',          // arbitrary port — fine
    'http://172.16.5.5:11434',
    'https://ollama.example.com',
    'http://169.254.169.254:11434',  // link-local allowed by default — it's their box
    'http://[fe80::1]:11434',
  ])('allows %s', (url) => {
    expect(() => assertSafeOllamaUrl(url)).not.toThrow()
  })

  // Plain input validation still applies — these are typos, not intent.
  it('rejects a non-http(s) scheme', () => {
    expect(() => assertSafeOllamaUrl('file:///etc/passwd')).toThrow()
    expect(() => assertSafeOllamaUrl('gopher://10.0.0.1')).toThrow()
  })

  it('rejects an unparseable or empty URL', () => {
    expect(() => assertSafeOllamaUrl('not a url')).toThrow()
    expect(() => assertSafeOllamaUrl('')).toThrow()
  })
})

describe('assertSafeOllamaUrl — opt-in link-local block (OLLAMA_BLOCK_LINK_LOCAL=1)', () => {
  const ON = { OLLAMA_BLOCK_LINK_LOCAL: '1' }

  it('blocks the obvious literal link-local / metadata addresses', () => {
    expect(() => assertSafeOllamaUrl('http://169.254.169.254/latest/meta-data/', ON)).toThrow()
    expect(() => assertSafeOllamaUrl('http://169.254.1.1:11434', ON)).toThrow()
    expect(() => assertSafeOllamaUrl('http://[fe80::1]:11434', ON)).toThrow()
  })

  it('still allows normal localhost / LAN targets when the block is on', () => {
    expect(() => assertSafeOllamaUrl('http://localhost:11434', ON)).not.toThrow()
    expect(() => assertSafeOllamaUrl('http://192.168.1.50:11434', ON)).not.toThrow()
  })
})
