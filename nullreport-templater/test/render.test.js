import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { render } from '../index.js'

// End-to-end characterization: fabricate a minimal .docx (a zip with
// word/document.xml), run the full render pipeline, read the result back.
// No source changes. JSZip is already a templater dependency.

const NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

async function makeDocx(bodyXml) {
  const zip = new JSZip()
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:document xmlns:w="${NS}"><w:body>${bodyXml}</w:body></w:document>`
  )
  return zip.generateAsync({ type: 'nodebuffer' })
}

async function readDocumentXml(buffer) {
  const zip = await JSZip.loadAsync(buffer)
  return zip.file('word/document.xml').async('string')
}

test('render substitutes a placeholder end-to-end', async () => {
  const docx = await makeDocx('<w:p><w:r><w:t>Hello {{name}}</w:t></w:r></w:p>')
  const xml = await readDocumentXml(await render(docx, { name: 'World' }))
  assert.match(xml, /Hello World/)
})

test('render drops a missing placeholder', async () => {
  const docx = await makeDocx('<w:p><w:r><w:t>[{{missing}}]</w:t></w:r></w:p>')
  const xml = await readDocumentXml(await render(docx, {}))
  assert.match(xml, /\[\]/)
  assert.doesNotMatch(xml, /\{\{missing\}\}/)
})

test('render expands a {{#loop}} over an array', async () => {
  const body =
    '<w:p><w:r><w:t>{{#items}}{{name}};{{/items}}</w:t></w:r></w:p>'
  const xml = await readDocumentXml(await render(await makeDocx(body), { items: [{ name: 'a' }, { name: 'b' }] }))
  assert.match(xml, /a;/)
  assert.match(xml, /b;/)
})

test('render throws on a DOCX without word/document.xml', async () => {
  const zip = new JSZip()
  zip.file('foo.txt', 'bar')
  const buf = await zip.generateAsync({ type: 'nodebuffer' })
  await assert.rejects(() => render(buf, {}), /word\/document\.xml not found/)
})
