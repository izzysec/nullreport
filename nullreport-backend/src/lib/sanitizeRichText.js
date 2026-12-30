import sanitizeHtml from 'sanitize-html'

// Allowlist mirrors what the TipTap editor can produce (StarterKit + tables,
// images, code blocks, underline, text-align, links, text color, highlight).
// Because stored content is already TipTap-normalised to this set, sanitising
// it strips nothing legitimate — it only removes injected <script>, event
// handlers, and dangerous URL schemes.
//
// Documented attack payloads are preserved: a pentester types or code-blocks a
// payload, which TipTap stores as ESCAPED text (&lt;script&gt;…). The sanitiser
// works on parsed elements, never on text content, so escaped payloads pass
// through verbatim and still render/export as literal characters.

const COLOR = [
  /^#(?:[0-9a-fA-F]{3,8})$/,
  /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/,
  /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)$/,
  /^[a-zA-Z]+$/, // named colours (red, transparent, …)
]

const OPTIONS = {
  allowedTags: [
    'p', 'br', 'hr', 'div', 'span',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'sub', 'sup', 'mark',
    'ul', 'ol', 'li',
    'blockquote', 'pre', 'code',
    'a', 'img',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'colgroup', 'col',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel', 'title'],
    img: ['src', 'alt', 'title', 'width', 'height', 'style'],
    span: ['style', 'class', 'data-color'],
    mark: ['style', 'data-color'],
    p: ['style'],
    div: ['style'],
    h1: ['style'], h2: ['style'], h3: ['style'], h4: ['style'], h5: ['style'], h6: ['style'],
    code: ['class'],
    pre: ['class'],
    li: ['style'],
    ol: ['start', 'style'],
    ul: ['style'],
    col: ['style', 'span'],
    colgroup: ['span'],
    td: ['colspan', 'rowspan', 'style', 'colwidth', 'data-colwidth'],
    th: ['colspan', 'rowspan', 'style', 'colwidth', 'data-colwidth'],
    table: ['style'],
  },
  allowedStyles: {
    '*': {
      color: COLOR,
      'background-color': COLOR,
      'text-align': [/^(?:left|right|center|justify)$/],
    },
  },
  // http(s)/mailto for links; images additionally allow data: (the templater
  // supports inline base64 images). javascript:/vbscript: etc. are rejected.
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  allowProtocolRelative: false,
  // Default nonTextTags (script, style, textarea, option) have their text
  // contents dropped entirely, not just the tags.
  transformTags: {
    // Reverse-tabnabbing hardening: any link opening a new tab gets rel set.
    a: (tagName, attribs) => {
      if (attribs.target === '_blank') {
        attribs.rel = 'noopener noreferrer'
      }
      return { tagName, attribs }
    },
  },
}

export function sanitizeRichText(html) {
  if (typeof html !== 'string' || html === '') return html
  return sanitizeHtml(html, OPTIONS)
}

// Sanitise every string value in a flat field map (finding field values),
// leaving non-string values (numbers, arrays) untouched.
export function sanitizeFieldMap(obj) {
  if (!obj || typeof obj !== 'object') return obj
  const out = {}
  for (const [key, value] of Object.entries(obj)) {
    out[key] = typeof value === 'string' ? sanitizeRichText(value) : value
  }
  return out
}

// Sanitise the rich-text `value` of each custom field, preserving everything else.
export function sanitizeCustomFields(customFields) {
  if (!Array.isArray(customFields)) return customFields
  return customFields.map(cf => ({
    ...cf,
    value: typeof cf?.value === 'string' ? sanitizeRichText(cf.value) : cf?.value,
  }))
}
