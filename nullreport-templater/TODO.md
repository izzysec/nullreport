# NullReport Templater - TODO

## Completed

### Phase 1: Simple Placeholders
- `{{fieldName}}` replacement
- Nested data support: `{{client.name}}`
- XML run merging to handle Word's text fragmentation

### Phase 2: Loops
- `{{#arrayName}}...{{/arrayName}}` syntax
- Auto-detects table rows vs paragraphs
- Magic variables: `_index`, `_num`, `_first`, `_last`
- Nested loops supported

### Phase 3: Images
- Images embedded in HTML content (from TipTap editor) auto-converted
- Supports PNG, JPEG, GIF with auto-detection
- Auto-scales to max 6 inches wide
- Works inside loops (each finding can have screenshots)

### Phase 4: Rich HTML Content
- HTML string values auto-converted to DOCX XML
- Supported elements: paragraphs, headings (h1-h6), bold, italic, underline, strikethrough, inline code, code blocks, ordered lists, unordered lists, nested lists, tables, links, block-level images, inline images
- Unique numbering per ordered list (restart at 1)
- Images resolved from file paths on disk

### Phase 5: Image Sizing & Alignment
- Images from TipTap support width and alignment
- Alignment: left, center, right
- Width in pixels preserved from editor
- TipTap images extract width from style, alignment from parent div

### Phase 6: Text Styling
- Text color from `<span style="color: #xxx">`
- Highlight/marker from `<mark>` or `style="background-color: #xxx"`
- Supports hex, rgb(), and named colors

### Phase 7: Robust List Numbering
- Injects own bullet/ordered list definitions with high IDs (100, 101)
- Works with any template regardless of existing numbering definitions
- Bullets indented to appear nested under template numbering
- 3 nesting levels: • ◦ ▪ for bullets, 1. a. i. for ordered

### Phase 8: Conditionals
- `{{#if condition}}...{{/if}}` syntax
- `{{#if condition}}...{{else}}...{{/if}}` with else blocks
- Truthy checks: `{{#if fieldName}}`, `{{#if arrayName}}`
- Comparisons: `==`, `!=`, `>`, `>=`, `<`, `<=`
- Works with strings and numbers
- Nested conditionals supported
- Works inside loops with loop variables

### Phase 9: Filters
- `{{field | d:'N/A'}}` - Default value if empty
- `{{field | upper}}` - UPPERCASE
- `{{field | lower}}` - lowercase
- `{{field | title}}` - Title Case
- `{{field | capitalize}}` - Capitalize first
- `{{date | date:'short'}}` - Date formatting (short, long, iso, us, eu)
- Chained filters: `{{field | d:'N/A' | upper}}`

### Phase 10: Page Breaks
- `{{pageBreak}}` - Insert page break
- Works anywhere in document
- Can be used with conditionals: `{{#if _last}}{{else}}{{pageBreak}}{{/if}}`

### Phase 11: ID Formatting
- `{{_num | changeID:'VULN'}}` - Format as VULN-001, VULN-002, etc.
- Zero-padded to 3 digits
- Customizable prefix

### Phase 12: Bookmarks & Cross-References
- `{{bookmark}}` - Creates bookmark named `finding_1`, `finding_2`, etc.
- `{{bookmark:'prefix_'}}` - Custom prefix: `prefix_1`, `prefix_2`, etc.
- `{{ref:title}}` - Creates clickable hyperlink to bookmark, using field value as text
- `{{ref:'Click here'}}` - Creates hyperlink with static text
- Useful for linking summary tables to detailed findings

---

## Templating Features TODO (from PwnDoc comparison)

### Lower Priority
- [ ] **Array filters**
  - `| sort:'field'` - Sort by field
  - `| count` or `| length` - Count items
  - `| reverse` - Reverse order
  - `| where:'field':'value'` - Filter items
- [ ] **Table of contents** - Auto-generate from headings
- [ ] **Template validation** - Check for missing placeholders before render
