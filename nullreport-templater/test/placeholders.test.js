import { test } from 'node:test'
import assert from 'node:assert/strict'
import { replacePlaceholders, mergeTextRuns } from '../placeholders.js'

// Characterization tests for the core placeholder substitution. No source changes.

test('replacePlaceholders substitutes a simple field', () => {
  assert.equal(replacePlaceholders('<w:t>{{name}}</w:t>', { name: 'Acme' }), '<w:t>Acme</w:t>')
})

test('replacePlaceholders resolves dotted paths', () => {
  assert.equal(replacePlaceholders('{{client.name}}', { client: { name: 'Acme' } }), 'Acme')
})

test('replacePlaceholders tolerates surrounding whitespace in the key', () => {
  assert.equal(replacePlaceholders('{{  name  }}', { name: 'X' }), 'X')
})

test('replacePlaceholders removes missing / null values (renders empty)', () => {
  assert.equal(replacePlaceholders('[{{missing}}]', {}), '[]')
  assert.equal(replacePlaceholders('[{{x}}]', { x: null }), '[]')
})

test('replacePlaceholders renders 0 and false (not treated as "empty")', () => {
  assert.equal(replacePlaceholders('{{count}}', { count: 0 }), '0')
  assert.equal(replacePlaceholders('{{flag}}', { flag: false }), 'false')
})

test('replacePlaceholders XML-escapes the substituted value', () => {
  assert.equal(replacePlaceholders('{{x}}', { x: 'A & <B>' }), 'A &amp; &lt;B&gt;')
})

test('replacePlaceholders applies filters', () => {
  assert.equal(replacePlaceholders('{{name | upper}}', { name: 'acme' }), 'ACME')
  assert.equal(replacePlaceholders("{{missing | d:'N/A'}}", {}), 'N/A')
  assert.equal(replacePlaceholders("{{_num | changeID:'VULN'}}", { _num: 3 }), 'VULN-003')
})

test('replacePlaceholders leaves internal markers untouched (image:, __, pageBreak)', () => {
  assert.equal(replacePlaceholders('{{image:logo}}', {}), '{{image:logo}}')
  assert.equal(replacePlaceholders('{{__loopMarker}}', {}), '{{__loopMarker}}')
  assert.equal(replacePlaceholders('{{pageBreak}}', {}), '{{pageBreak}}')
})

test('mergeTextRuns leaves non-fragmented runs unchanged', () => {
  assert.equal(mergeTextRuns('<w:t>hello</w:t>'), '<w:t>hello</w:t>')
  assert.equal(mergeTextRuns('<w:t>{{name}}</w:t>'), '<w:t>{{name}}</w:t>')
})

test('mergeTextRuns rejoins a placeholder split across two runs', () => {
  const input = '<w:r><w:t>{{</w:t></w:r><w:r><w:t>name}}</w:t></w:r>'
  // The merged text lands in the second run; the first run is left empty.
  assert.equal(mergeTextRuns(input), '<w:r></w:r><w:r><w:t>{{name}}</w:t></w:r>')
})
