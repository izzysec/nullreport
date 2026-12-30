import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { processBookmarks, resetBookmarkCounter } from '../bookmarks.js'

// Characterization tests for bookmark / cross-reference markers.
// These also cover the escapeXml usage so the dedup refactor stays behavior-safe.

beforeEach(() => resetBookmarkCounter())

test('{{bookmark}} emits a zero-width DOCX bookmark named from the loop number', () => {
  assert.equal(
    processBookmarks('{{bookmark}}', { _num: 3 }),
    '<w:bookmarkStart w:id="1000" w:name="finding_3"/><w:bookmarkEnd w:id="1000"/>'
  )
})

test("{{bookmark:'prefix_'}} uses a custom prefix", () => {
  assert.equal(
    processBookmarks("{{bookmark:'vuln_'}}", { _num: 2 }),
    '<w:bookmarkStart w:id="1000" w:name="vuln_2"/><w:bookmarkEnd w:id="1000"/>'
  )
})

test('{{ref:field}} links to the finding bookmark using the field value as text', () => {
  const out = processBookmarks('{{ref:title}}', { _num: 1, title: 'SQL Injection' })
  assert.match(out, /w:anchor="finding_1"/)
  assert.match(out, /SQL Injection/)
})

test("{{ref:'static'}} uses static text and XML-escapes it", () => {
  const out = processBookmarks("{{ref:'A & B'}}", { _num: 1 })
  assert.match(out, /A &amp; B/)
})
