# NullReport Templater

A lightweight DOCX templating engine built for NullReport. Its only dependencies are JSZip and node-html-parser.

## Installation

```bash
npm install
```

## Quick Start

```javascript
import { render } from './index.js';
import { readFileSync, writeFileSync } from 'fs';

const template = readFileSync('template.docx');
const data = {
  client_name: 'Acme Corp',
  findings: [
    { title: 'SQL Injection', severity: 'Critical' },
    { title: 'XSS', severity: 'High' }
  ]
};

const output = await render(template, data);
writeFileSync('report.docx', output);
```

---

## Features

| Feature | Status | Syntax |
|---------|--------|--------|
| Simple placeholders | ✅ | `{{fieldName}}` |
| Nested data | ✅ | `{{client.name}}` |
| Loops | ✅ | `{{#items}}...{{/items}}` |
| Loop in tables | ✅ | Auto-duplicates `<w:tr>` rows |
| Loop in lists | ✅ | Auto-duplicates list items |
| Images | ✅ | Auto-embedded from HTML content |
| Images in loops | ✅ | Each item can have different images |
| Headers/Footers | ✅ | Processed automatically |
| TipTap rich content | ✅ | Bold, italic, lists, tables, links |
| Text colors | ✅ | From TipTap editor |
| Highlighting | ✅ | From TipTap editor |
| Conditionals | ✅ | `{{#if x}}...{{else}}...{{/if}}`, with `==`, `!=`, `>`, `>=`, `<`, `<=` |
| Filters | ✅ | `{{x \| upper}}`, `{{x \| d:'N/A'}}`, `{{date \| date:'long'}}`, `{{_num \| changeID:'F'}}` |
| Page breaks | ✅ | `{{pageBreak}}` |
| Bookmarks and links | ✅ | `{{bookmark}}`, `{{ref:title}}` |

The full syntax reference, written for NullReport users, is in
[docs/template-syntax.md](../docs/template-syntax.md).

---

## Syntax Reference

### Simple Placeholders

Replace `{{fieldName}}` with value from data.

**Template:**
```
Report for {{client_name}}
Date: {{report_date}}
```

**Data:**
```javascript
{
  client_name: 'Acme Corporation',
  report_date: '2026-01-04'
}
```

**Output:**
```
Report for Acme Corporation
Date: 2026-01-04
```

### Nested Data

Access nested objects with dot notation.

**Template:**
```
Client: {{client.name}}
Contact: {{client.contact}}
```

**Data:**
```javascript
{
  client: {
    name: 'Acme Corp',
    contact: 'John Doe'
  }
}
```

---

### Loops

Repeat content for each item in an array.

**Syntax:**
```
{{#arrayName}}
  ...content with {{field}} placeholders...
{{/arrayName}}
```

**Template:**
```
{{#findings}}
{{title}} - {{severity}}
{{/findings}}
```

**Data:**
```javascript
{
  findings: [
    { title: 'SQL Injection', severity: 'Critical' },
    { title: 'XSS', severity: 'High' },
    { title: 'CSRF', severity: 'Medium' }
  ]
}
```

**Output:**
```
SQL Injection - Critical
XSS - High
CSRF - Medium
```

### Loop Magic Variables

Inside loops, these variables are automatically available:

| Variable | Description | Example |
|----------|-------------|---------|
| `{{_index}}` | Zero-based index | 0, 1, 2... |
| `{{_num}}` | One-based number | 1, 2, 3... |
| `{{_first}}` | True if first item | true/false |
| `{{_last}}` | True if last item | true/false |

**Template:**
```
{{#findings}}
{{_num}}. {{title}}
{{/findings}}
```

**Output:**
```
1. SQL Injection
2. XSS
3. CSRF
```

### Table Loops

When loop markers are inside a table row, the entire row is duplicated.

**Template:**

| # | Title | Severity | CVSS |
|---|-------|----------|------|
| {{#findings}}{{_num}} | {{title}} | {{severity}} | {{cvss}}{{/findings}} |

**Output:**

| # | Title | Severity | CVSS |
|---|-------|----------|------|
| 1 | SQL Injection | Critical | 9.8 |
| 2 | XSS | High | 7.5 |
| 3 | CSRF | Medium | 5.0 |

### List Loops

When loop markers are inside a bullet/numbered list, the list item is duplicated.

**Template:**
```
• {{#findings}}{{title}}{{/findings}}
```

**Output:**
```
• SQL Injection
• XSS
• CSRF
```

**Numbered lists work the same way:**
```
1. {{#findings}}{{title}}{{/findings}}
```

**Output:**
```
1. SQL Injection
2. XSS
3. CSRF
```

### Nested Loops

Loops can be nested for complex structures.

**Template:**
```
{{#sections}}
Section: {{name}}
{{#items}}
  - {{title}}
{{/items}}
{{/sections}}
```

---

### Images

Images embedded in rich text content (from TipTap editor) are automatically converted and included in the DOCX output. No special placeholder syntax is needed: paste or upload images in the editor and they'll be embedded in the export.

### Supported Image Formats

| Format | Extension | Auto-detected |
|--------|-----------|---------------|
| PNG | .png | ✅ |
| JPEG | .jpg, .jpeg | ✅ |
| GIF | .gif | ✅ |

Other formats (such as WebP) are not detected or converted.

### Image Sizing & Alignment

- Images are automatically scaled to max 6 inches wide
- Aspect ratio is preserved
- Dimensions set in the editor are preserved
- Alignment (left, center, right) from the editor is preserved

---

## API Reference

### `render(docxBuffer, data)`

Main function to process a DOCX template.

**Parameters:**
- `docxBuffer` (Buffer | ArrayBuffer | Uint8Array): the template DOCX file
- `data` (Object): key-value pairs for placeholder replacement

**Returns:**
- `Promise<Buffer>`: the processed DOCX file

**Example:**
```javascript
import { render } from './index.js';

const output = await render(templateBuffer, {
  client_name: 'Acme Corp',
  findings: [...]
});
```

---

## Data Structure Examples

### Simple Report

```javascript
{
  report_title: 'Security Assessment Report',
  client_name: 'Acme Corporation',
  report_date: '2026-01-04',
  consultant: 'Jane Doe',
  executive_summary: 'We identified 5 vulnerabilities...'
}
```

### Report with Findings

```javascript
{
  client_name: 'Acme Corporation',
  report_date: '2026-01-04',

  findings: [
    {
      title: 'SQL Injection in Login Form',
      severity: 'Critical',
      cvss: '9.8',
      description: '<p>The login form is vulnerable...</p>',  // HTML with embedded images
      impact: '<p>An attacker could bypass authentication...</p>',
      remediation: '<p>Use parameterized queries...</p>'
    },
    {
      title: 'Cross-Site Scripting (XSS)',
      severity: 'High',
      cvss: '7.5',
      description: '<p>Reflected XSS in search...</p>',
      impact: '<p>An attacker could execute scripts...</p>',
      remediation: '<p>Sanitize all user input...</p>'
    }
  ],

  // Summary counts
  total_findings: 2,
  critical_count: 1,
  high_count: 1
}
```

### Nested Structure

```javascript
{
  client: {
    name: 'Acme Corp',
    contact: {
      name: 'John Smith',
      email: 'john@acme.com'
    },
    address: {
      city: 'New York',
      country: 'USA'
    }
  },

  scope: {
    applications: ['Web App', 'Mobile App', 'API'],
    ip_ranges: ['10.0.0.0/24', '192.168.1.0/24']
  }
}
```

---

## Template Best Practices

### 1. Keep placeholders on single line when possible

**Good:**
```
{{client_name}}
```

**Avoid:**
```
{{client_
name}}
```

### 2. For loops, keep markers in same paragraph/cell

**Good (table):**
```
| {{#findings}}{{title}} | {{severity}}{{/findings}} |
```

**Good (list):**
```
• {{#findings}}{{title}}{{/findings}}
```

### 3. Test with sample data first

Create a test script with your actual data structure before building complex templates.

### 4. Use meaningful field names

```javascript
// Good
{ finding_title: '...', finding_severity: '...' }

// Avoid
{ ft: '...', fs: '...' }
```

---

## Troubleshooting

### "Word found unreadable content"

This usually means malformed XML. Common causes:
- Placeholder split across formatting (try retyping it)
- Image insertion failed (check file path exists)

### Placeholders not replaced

- Check spelling matches exactly (case-sensitive)
- Check nested path is correct: `{{client.name}}` needs `{ client: { name: '...' } }`
- Ensure no extra spaces: `{{ name }}` won't match `{{name}}`

### Loop not working

- Ensure data is an array: `findings: [...]` not `findings: {...}`
- Check opening `{{#name}}` matches closing `{{/name}}`

### Images not appearing

- Ensure image was properly pasted/uploaded in the editor
- Check image is valid PNG/JPEG/GIF
- Check browser console for image loading errors

---

## Limitations

### Current Limitations

1. **Image formats**: PNG, JPEG, and GIF only
2. **Image max size**: images scale to max 6 inches wide

### Word Compatibility

- Tested with Microsoft Word (macOS/Windows)
- Should work with LibreOffice, Google Docs import
- Some advanced Word features may not be preserved

---

## Roadmap

See [TODO.md](./TODO.md) for detailed roadmap.

### Completed
- ✅ Phase 1: Simple placeholders
- ✅ Phase 2: Loops (paragraph, table row, list)
- ✅ Phase 3: Images (embedded in HTML content)
- ✅ Phase 4: TipTap rich content (bold, italic, lists, tables, links)
- ✅ Phase 5: Image sizing & alignment
- ✅ Phase 6: Text colors & highlighting
- ✅ Phase 7: Robust list numbering
- ✅ Phase 8: Conditionals
- ✅ Phase 9: Filters
- ✅ Phase 10: Page breaks
- ✅ Phase 11: Finding ID formatting
- ✅ Phase 12: Bookmarks and cross-references

### Ideas
- Array filters (sort, count, reverse, where)
- Table of contents
- Template validation before render

---

## License

MIT. Built for NullReport.

---

## Contributing

This is part of the NullReport project. See [CONTRIBUTING.md](../CONTRIBUTING.md) for contribution guidelines.
