import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseFilters, applyFilters } from '../filters.js'

// Characterization tests — pin the CURRENT behavior of the filter pipeline.
// Includes a couple of documented quirks (empty-arg -> null, capitalize keeps
// the tail as-is). No source files are modified.

test('parseFilters: a field with no filters', () => {
  assert.deepEqual(parseFilters('field'), { field: 'field', filters: [] })
})

test('parseFilters: a bare filter has a null arg', () => {
  assert.deepEqual(parseFilters('name | upper'), { field: 'name', filters: [{ name: 'upper', arg: null }] })
})

test('parseFilters: quoted arg plus chained filters', () => {
  assert.deepEqual(parseFilters("name | d:'N/A' | upper"), {
    field: 'name',
    filters: [{ name: 'd', arg: 'N/A' }, { name: 'upper', arg: null }],
  })
})

test('parseFilters: an empty-string arg becomes null (characterized quirk)', () => {
  // {{x | d:''}} -> arg is null because of `match[3] || null`
  assert.deepEqual(parseFilters("x | d:''"), { field: 'x', filters: [{ name: 'd', arg: null }] })
})

test('parseFilters: unparseable filter parts are silently dropped', () => {
  assert.deepEqual(parseFilters('f | bad-filter'), { field: 'f', filters: [] })
})

test('applyFilters: upper / lower / title / capitalize', () => {
  assert.equal(applyFilters('hello', [{ name: 'upper', arg: null }]), 'HELLO')
  assert.equal(applyFilters('HELLO', [{ name: 'lower', arg: null }]), 'hello')
  assert.equal(applyFilters('hello world', [{ name: 'title', arg: null }]), 'Hello World')
  // capitalize only uppercases the first char — it does NOT lowercase the rest
  assert.equal(applyFilters('hELLo', [{ name: 'capitalize', arg: null }]), 'HELLo')
})

test('applyFilters: default (d) fills empty/null/undefined only', () => {
  assert.equal(applyFilters('', [{ name: 'd', arg: 'N/A' }]), 'N/A')
  assert.equal(applyFilters(null, [{ name: 'd', arg: 'N/A' }]), 'N/A')
  assert.equal(applyFilters(undefined, [{ name: 'd', arg: 'N/A' }]), 'N/A')
  assert.equal(applyFilters('Acme', [{ name: 'd', arg: 'N/A' }]), 'Acme')
  assert.equal(applyFilters(0, [{ name: 'd', arg: 'N/A' }]), 0) // 0 is not "empty"
})

test('applyFilters: changeID pads to 3 digits; non-numeric becomes 000', () => {
  assert.equal(applyFilters(5, [{ name: 'changeID', arg: 'VULN' }]), 'VULN-005')
  assert.equal(applyFilters('12', [{ name: 'changeID', arg: 'F' }]), 'F-012')
  assert.equal(applyFilters('abc', [{ name: 'changeID', arg: 'X' }]), 'X-000')
  assert.equal(applyFilters(7, [{ name: 'changeID', arg: null }]), 'ID-007') // default prefix
})

test('applyFilters: an unknown filter returns the value unchanged', () => {
  assert.equal(applyFilters('hi', [{ name: 'definitelyNotAFilter', arg: null }]), 'hi')
})

test('applyFilters: date short/long on a local Date (timezone-safe)', () => {
  const d = new Date(2024, 0, 15) // local Jan 15 2024
  assert.equal(applyFilters(d, [{ name: 'date', arg: 'short' }]), '1/15/2024')
  assert.equal(applyFilters(d, [{ name: 'date', arg: 'long' }]), 'January 15, 2024')
})

test('applyFilters: date returns input unchanged when unparseable, empty when falsy', () => {
  assert.equal(applyFilters('not-a-date', [{ name: 'date', arg: 'short' }]), 'not-a-date')
  assert.equal(applyFilters('', [{ name: 'date', arg: 'short' }]), '')
})
