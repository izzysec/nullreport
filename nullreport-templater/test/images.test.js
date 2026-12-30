import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { processImages } from '../images.js'

// Characterization tests for {{image:=src}} embedding. No source changes.

const EMPTY_RELS =
  '<?xml version="1.0"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n</Relationships>'
const EMPTY_CT =
  '<?xml version="1.0"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n</Types>'
// A real 1x1 transparent PNG
const PNG_1x1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

test('returns xml unchanged when there are no image markers', async () => {
  const xml = '<w:p><w:r><w:t>no images</w:t></w:r></w:p>'
  assert.equal(await processImages(xml, {}, new JSZip()), xml)
})

test('embeds a base64 PNG: replaces the marker with a drawing, adds media + relationship', async () => {
  const zip = new JSZip()
  zip.file('word/_rels/document.xml.rels', EMPTY_RELS)
  zip.file('[Content_Types].xml', EMPTY_CT)
  const xml = `<w:p><w:r><w:t xml:space="preserve">{{image:=${PNG_1x1}}}</w:t></w:r></w:p>`

  const out = await processImages(xml, {}, zip)

  assert.match(out, /<w:drawing>/)
  assert.match(out, /r:embed="rId1"/)
  assert.doesNotMatch(out, /\{\{image:/) // marker consumed

  assert.ok(zip.file('word/media/image1.png'), 'the image was written to word/media/image1.png')

  const rels = await zip.file('word/_rels/document.xml.rels').async('string')
  assert.match(rels, /relationships\/image/)
})

test('drops a marker whose file path cannot be read (graceful, logs a warning)', async () => {
  const xml = '<w:p><w:r><w:t>{{image:=/no/such/file.png}}</w:t></w:r></w:p>'
  const out = await processImages(xml, {}, new JSZip())
  assert.doesNotMatch(out, /\{\{image:/)
})
