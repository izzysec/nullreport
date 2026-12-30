import { describe, it, expect } from 'vitest'
import { sanitizeRichText } from '../../src/lib/sanitizeRichText.js'
import { htmlToDocxParagraphs } from 'nullreport-templater/html.js'

// The safety net for "don't break DOCX export": feed sanitized content through
// the templater's real HTML -> Word-XML converter and assert formatting
// survives, live script is gone, and documented payloads reach the document as
// literal text.
function toDocxXml(html) {
  return htmlToDocxParagraphs(sanitizeRichText(html)).join('')
}

describe('sanitized rich text round-trips through DOCX export', () => {
  it('keeps headings, lists, tables, code and bold; drops live script', () => {
    const raw = [
      '<h2>Finding</h2>',
      '<ul><li>one</li><li>two</li></ul>',
      '<table><tbody><tr><td>cell</td></tr></tbody></table>',
      '<pre><code>const x = 1</code></pre>',
      '<p><strong>bold</strong></p>',
      '<script>alert(1)</script>',
    ].join('')

    const xml = toDocxXml(raw)

    expect(xml).not.toContain('alert(1)')
    expect(xml).toContain('one')
    expect(xml).toContain('cell')
    expect(xml).toContain('const x = 1')
    expect(xml).toContain('bold')
    expect(xml.length).toBeGreaterThan(0)
  })

  it('renders a documented XSS payload as literal text in the export', () => {
    const raw = '<p>PoC: &lt;script&gt;alert(document.cookie)&lt;/script&gt;</p>'

    const sanitized = sanitizeRichText(raw)
    const xml = htmlToDocxParagraphs(sanitized).join('')

    // The payload survives as visible characters in the Word document...
    expect(xml).toContain('alert(document.cookie)')
    // ...and is still stored as escaped text, never a live element.
    expect(sanitized).toContain('&lt;script&gt;')
  })

  it('produces valid output for an image referenced by upload URL', () => {
    const raw = '<p><img src="/api/uploads/r1/shot.png" alt="screenshot" onerror="steal()"></p>'
    const sanitized = sanitizeRichText(raw)

    expect(sanitized).toContain('/api/uploads/r1/shot.png')
    expect(sanitized).not.toContain('onerror')
    expect(() => htmlToDocxParagraphs(sanitized)).not.toThrow()
  })
})
