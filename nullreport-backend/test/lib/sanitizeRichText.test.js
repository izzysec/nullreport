import { describe, it, expect } from 'vitest'
import { sanitizeRichText, sanitizeFieldMap, sanitizeCustomFields } from '../../src/lib/sanitizeRichText.js'

describe('sanitizeRichText — strips dangerous markup', () => {
  it('drops a live <script> tag and its contents', () => {
    const out = sanitizeRichText('<p>hi</p><script>alert(document.cookie)</script>')
    expect(out).not.toContain('<script')
    expect(out).not.toContain('alert(document.cookie)')
    expect(out).toContain('<p>hi</p>')
  })

  it('strips event-handler attributes but keeps the element', () => {
    const out = sanitizeRichText('<img src="/api/uploads/r1/a.png" onerror="alert(1)">')
    expect(out).toContain('src="/api/uploads/r1/a.png"')
    expect(out).not.toContain('onerror')
  })

  it('removes javascript: URLs on links', () => {
    const out = sanitizeRichText('<a href="javascript:alert(1)">x</a>')
    expect(out).not.toContain('javascript:')
  })

  it('removes iframe/object/embed/form', () => {
    const out = sanitizeRichText('<iframe src="evil"></iframe><form><object></object><embed></form>')
    expect(out).not.toMatch(/<(iframe|object|embed|form)/)
  })
})

describe('sanitizeRichText — preserves legitimate rich text', () => {
  it('keeps headings, lists, tables, code blocks, links, images, colors', () => {
    const html = [
      '<h2>Title</h2>',
      '<ul><li>one</li><li>two</li></ul>',
      '<table><tbody><tr><td>cell</td></tr></tbody></table>',
      '<pre><code>const x = 1</code></pre>',
      '<p><a href="https://example.com">link</a></p>',
      '<p><img src="/api/uploads/r1/a.png" alt="shot"></p>',
      '<p><span style="color: #ff0000">red</span></p>',
      '<p><strong>bold</strong> <em>italic</em> <u>under</u></p>',
    ].join('')
    const out = sanitizeRichText(html)
    expect(out).toContain('<h2>Title</h2>')
    expect(out).toContain('<li>one</li>')
    expect(out).toContain('<td>cell</td>')
    expect(out).toContain('const x = 1')
    expect(out).toContain('href="https://example.com"')
    expect(out).toContain('src="/api/uploads/r1/a.png"')
    expect(out).toContain('color')
    expect(out).toContain('<strong>bold</strong>')
  })
})

describe('sanitizeRichText — PRESERVES documented payloads (escaped text)', () => {
  it('leaves an escaped <script> payload visible as literal text', () => {
    // What TipTap stores when a pentester types/code-blocks a payload.
    const html = '<p>PoC: &lt;script&gt;alert(document.cookie)&lt;/script&gt;</p>'
    const out = sanitizeRichText(html)
    expect(out).toContain('&lt;script&gt;alert(document.cookie)&lt;/script&gt;')
  })

  it('preserves an escaped img/onerror payload inside a code block', () => {
    const html = '<pre><code>&lt;img src=x onerror=alert(1)&gt;</code></pre>'
    const out = sanitizeRichText(html)
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('preserves a javascript: payload written as literal text', () => {
    const html = '<p>Try: <code>javascript:alert(1)</code></p>'
    const out = sanitizeRichText(html)
    expect(out).toContain('javascript:alert(1)')
  })
})

describe('helpers for finding content', () => {
  it('sanitizeFieldMap sanitizes string values and leaves non-strings', () => {
    const out = sanitizeFieldMap({
      description: '<p>ok</p><script>bad()</script>',
      count: 3,
    })
    expect(out.description).not.toContain('<script')
    expect(out.count).toBe(3)
  })

  it('sanitizeCustomFields sanitizes each value, keeps names', () => {
    const out = sanitizeCustomFields([{ name: 'Notes', value: '<p>x</p><script>y</script>' }])
    expect(out[0].name).toBe('Notes')
    expect(out[0].value).not.toContain('<script')
  })

  it('passes through empty/undefined safely', () => {
    expect(sanitizeRichText('')).toBe('')
    expect(sanitizeRichText(undefined)).toBe(undefined)
    expect(sanitizeCustomFields(undefined)).toBe(undefined)
  })
})
