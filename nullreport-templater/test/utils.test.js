import { test } from 'node:test'
import assert from 'node:assert/strict'
import { escapeXml, unescapeXml, decodeHtmlEntities, getNestedValue, findLastTagIndex } from '../utils.js'

// Characterization tests: these pin the CURRENT behavior of the (fragile)
// templater so future changes can be made safely. They describe what the code
// does today, not what it "should" do. A failure here means behavior changed;
// review it, don't assume it's wrong. No source files are modified.

test('escapeXml escapes the five XML special characters', () => {
  assert.equal(escapeXml(`a & b < c > d "e" 'f'`), `a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;`)
})

test('escapeXml escapes & before angle brackets (no double-escaping)', () => {
  assert.equal(escapeXml('<a> & </a>'), '&lt;a&gt; &amp; &lt;/a&gt;')
})

test('escapeXml throws on non-string input (callers must pass a string)', () => {
  assert.throws(() => escapeXml(null), TypeError)
})

test('unescapeXml reverses the five XML entities', () => {
  assert.equal(unescapeXml('a &amp; b &lt; c &gt; &quot;x&quot; &apos;y&apos;'), `a & b < c > "x" 'y'`)
})

test('escapeXml/unescapeXml round-trips plain text', () => {
  const s = `Acme <Corp> & "Co." 'Ltd'`
  assert.equal(unescapeXml(escapeXml(s)), s)
})

test('decodeHtmlEntities decodes hex, decimal, and named entities', () => {
  assert.equal(decodeHtmlEntities('&#x2014;'), '\u2014') // em dash (hex)
  assert.equal(decodeHtmlEntities('&#8212;'), '\u2014') // em dash (decimal)
  assert.equal(decodeHtmlEntities('A&nbsp;B'), 'A B') // nbsp -> regular space
  assert.equal(decodeHtmlEntities('&mdash;&ndash;'), '\u2014\u2013')
  assert.equal(decodeHtmlEntities('&lsquo;&rsquo;&ldquo;&rdquo;'), '‘’“”')
  assert.equal(decodeHtmlEntities('&bull;&hellip;'), '•…')
  assert.equal(decodeHtmlEntities('Tom &amp; Jerry'), 'Tom & Jerry')
})

test('getNestedValue resolves dot paths', () => {
  assert.equal(getNestedValue({ client: { name: 'Acme' } }, 'client.name'), 'Acme')
})

test('getNestedValue returns falsy-but-defined values (0, false)', () => {
  assert.equal(getNestedValue({ a: { b: 0 } }, 'a.b'), 0)
  assert.equal(getNestedValue({ a: { b: false } }, 'a.b'), false)
})

test('getNestedValue returns undefined for missing paths', () => {
  assert.equal(getNestedValue({ a: 1 }, 'a.b.c'), undefined)
  assert.equal(getNestedValue({}, 'x'), undefined)
})

test('getNestedValue: a direct null path returns null, but descending through null returns undefined', () => {
  assert.equal(getNestedValue({ a: null }, 'a'), null) // the stored null is returned directly
  assert.equal(getNestedValue({ a: null }, 'a.b'), undefined) // cannot descend into null
})

test('findLastTagIndex matches the exact tag, skipping look-alikes like <w:pPr', () => {
  assert.equal(findLastTagIndex('<w:p attr><w:pPr>', '<w:p', 16), 0)
  assert.equal(findLastTagIndex('<w:p>', '<w:p', 4), 0)
  assert.equal(findLastTagIndex('abc', '<w:p', 2), -1)
})
