import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isHtml, htmlToDocxParagraphs } from '../html.js'

// Characterization tests for the HTML -> DOCX conversion. No source changes.

test('isHtml detects block-level HTML, rejects plain text and inline tags', () => {
  assert.equal(isHtml('<p>hi</p>'), true)
  assert.equal(isHtml('<h1>Title</h1>'), true)
  assert.equal(isHtml('  <ul><li>x</li></ul>'), true) // trims first
  assert.equal(isHtml('<table><tr><td>x</td></tr></table>'), true)
  assert.equal(isHtml('plain text'), false)
  assert.equal(isHtml('<span>x</span>'), false) // inline, not block
  assert.equal(isHtml('<strong>x</strong>'), false)
  assert.equal(isHtml('<paragraph>'), false) // <p must be followed by space or >
  assert.equal(isHtml(123), false) // non-string
})

test('htmlToDocxParagraphs: a paragraph becomes one w:p with a run', () => {
  assert.deepEqual(htmlToDocxParagraphs('<p>Hello</p>'), [
    '<w:p><w:r><w:t xml:space="preserve">Hello</w:t></w:r></w:p>',
  ])
})

test('htmlToDocxParagraphs: bold maps to <w:b/> in run properties', () => {
  assert.deepEqual(htmlToDocxParagraphs('<p><strong>Bold</strong></p>'), [
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">Bold</w:t></w:r></w:p>',
  ])
})

test('htmlToDocxParagraphs: headings get the matching Heading style', () => {
  assert.deepEqual(htmlToDocxParagraphs('<h2>Title</h2>'), [
    '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t xml:space="preserve">Title</w:t></w:r></w:p>',
  ])
})

test('htmlToDocxParagraphs: multiple blocks produce multiple paragraphs', () => {
  assert.equal(htmlToDocxParagraphs('<p>A</p><p>B</p>').length, 2)
})

test('htmlToDocxParagraphs: a top-level text node is wrapped in a paragraph', () => {
  assert.deepEqual(htmlToDocxParagraphs('just text'), [
    '<w:p><w:r><w:t xml:space="preserve">just text</w:t></w:r></w:p>',
  ])
})

test('htmlToDocxParagraphs: unordered list items get bullet numbering (numId 101)', () => {
  const out = htmlToDocxParagraphs('<ul><li>one</li><li>two</li></ul>')
  assert.equal(out.length, 2)
  assert.match(out[0], /<w:numId w:val="101"\/>/)
  assert.match(out[0], /one/)
})

test('htmlToDocxParagraphs: a table becomes a w:tbl with its cells', () => {
  const out = htmlToDocxParagraphs('<table><tr><th>H</th></tr><tr><td>c</td></tr></table>')
  assert.equal(out.length, 1)
  assert.match(out[0], /^<w:tbl>/)
  assert.match(out[0], /H/)
  assert.match(out[0], /c/)
})

test('htmlToDocxParagraphs: <br> becomes a run with <w:br/>', () => {
  assert.match(htmlToDocxParagraphs('<p>a<br>b</p>')[0], /<w:br\/>/)
})

test('htmlToDocxParagraphs: text entities are decoded then re-escaped to valid XML', () => {
  assert.deepEqual(htmlToDocxParagraphs('<p>A &amp; B</p>'), [
    '<w:p><w:r><w:t xml:space="preserve">A &amp; B</w:t></w:r></w:p>',
  ])
})
