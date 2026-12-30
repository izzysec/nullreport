import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { ensureNumberingXml } from '../numbering.js'

// Characterization tests for list-numbering setup. No source changes.

test('ensureNumberingXml returns the expected numState', async () => {
  const numState = await ensureNumberingXml(new JSZip())
  assert.deepEqual(numState, {
    bulletNumId: 101,
    orderedNumId: 100,
    nextNumId: 102,
    newOrderedNumIds: [],
  })
})

test('ensureNumberingXml creates numbering.xml with bullet + ordered defs when absent', async () => {
  const zip = new JSZip()
  await ensureNumberingXml(zip)
  const numbering = await zip.file('word/numbering.xml').async('string')
  assert.match(numbering, /w:abstractNumId="100"/)
  assert.match(numbering, /w:abstractNumId="101"/)
  assert.match(numbering, /w:numId="100"/)
  assert.match(numbering, /w:numId="101"/)
})

test('ensureNumberingXml injects our defs into an existing numbering.xml that lacks them', async () => {
  const zip = new JSZip()
  zip.file(
    'word/numbering.xml',
    '<?xml version="1.0"?><w:numbering xmlns:w="x"><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'
  )
  await ensureNumberingXml(zip)
  const numbering = await zip.file('word/numbering.xml').async('string')
  assert.match(numbering, /w:abstractNumId="100"/)
  assert.match(numbering, /w:abstractNumId="101"/)
  assert.match(numbering, /w:numId="1"/) // original preserved
})

test('ensureNumberingXml leaves an already-injected numbering.xml unchanged', async () => {
  const zip = new JSZip()
  const pre =
    '<?xml version="1.0"?><w:numbering xmlns:w="x">' +
    '<w:abstractNum w:abstractNumId="100"/><w:abstractNum w:abstractNumId="101"/></w:numbering>'
  zip.file('word/numbering.xml', pre)
  await ensureNumberingXml(zip)
  assert.equal(await zip.file('word/numbering.xml').async('string'), pre)
})
