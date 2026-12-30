import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { processHyperlinks } from '../hyperlinks.js'

// Characterization tests for {{__hyperlink:url}}...{{/__hyperlink}} resolution.
// No source changes.

const EMPTY_RELS =
  '<?xml version="1.0"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n</Relationships>'

test('returns xml unchanged when there are no hyperlink markers', async () => {
  const xml = '<w:p><w:r><w:t>no links</w:t></w:r></w:p>'
  assert.equal(await processHyperlinks(xml, new JSZip()), xml)
})

test('converts a marker into a w:hyperlink and adds an external relationship', async () => {
  const zip = new JSZip()
  zip.file('word/_rels/document.xml.rels', EMPTY_RELS)
  const xml = '{{__hyperlink:https://example.com}}<w:r><w:t>link</w:t></w:r>{{/__hyperlink}}'
  const out = await processHyperlinks(xml, zip)
  assert.equal(out, '<w:hyperlink r:id="rId1"><w:r><w:t>link</w:t></w:r></w:hyperlink>')

  const rels = await zip.file('word/_rels/document.xml.rels').async('string')
  assert.match(rels, /Id="rId1"/)
  assert.match(rels, /Target="https:\/\/example\.com"/)
  assert.match(rels, /relationships\/hyperlink/)
  assert.match(rels, /TargetMode="External"/)
})

test('assigns sequential rIds to multiple links', async () => {
  const zip = new JSZip()
  zip.file('word/_rels/document.xml.rels', EMPTY_RELS)
  const xml =
    '{{__hyperlink:https://a.com}}<w:r><w:t>a</w:t></w:r>{{/__hyperlink}}' +
    '{{__hyperlink:https://b.com}}<w:r><w:t>b</w:t></w:r>{{/__hyperlink}}'
  const out = await processHyperlinks(xml, zip)
  assert.match(out, /<w:hyperlink r:id="rId1">/)
  assert.match(out, /<w:hyperlink r:id="rId2">/)
})
