import { test } from 'node:test'
import assert from 'node:assert/strict'
import { processPageBreaks } from '../pagebreaks.js'

// Characterization tests for {{pageBreak}} handling. No source changes.

const PB = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'

test('a paragraph containing only the marker becomes a page-break paragraph', () => {
  assert.equal(processPageBreaks('<w:p><w:r><w:t>{{pageBreak}}</w:t></w:r></w:p>'), PB)
})

test('a paragraph with other text keeps the text and appends a page break after it', () => {
  assert.equal(
    processPageBreaks('<w:p><w:r><w:t>Hello{{pageBreak}}</w:t></w:r></w:p>'),
    '<w:p><w:r><w:t>Hello</w:t></w:r></w:p>' + PB
  )
})

test('a bare marker with no enclosing paragraph is removed', () => {
  assert.equal(processPageBreaks('{{pageBreak}}'), '')
})

test('input without a marker is returned unchanged', () => {
  assert.equal(processPageBreaks('<w:p>hi</w:p>'), '<w:p>hi</w:p>')
})
