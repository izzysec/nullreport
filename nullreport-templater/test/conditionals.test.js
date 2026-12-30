import { test } from 'node:test'
import assert from 'node:assert/strict'
import { processConditionals } from '../conditionals.js'

// Characterization tests for {{#if}} / {{else}} / {{/if}}. No source changes.

test('truthy condition keeps content when true, drops it when false', () => {
  assert.equal(processConditionals('{{#if show}}YES{{/if}}', { show: true }), 'YES')
  assert.equal(processConditionals('{{#if show}}YES{{/if}}', { show: false }), '')
})

test('a missing field is falsy (content dropped)', () => {
  assert.equal(processConditionals('A{{#if x}}B{{/if}}C', {}), 'AC')
})

test('arrays are truthy only when non-empty', () => {
  assert.equal(processConditionals('{{#if items}}has{{/if}}', { items: [1] }), 'has')
  assert.equal(processConditionals('{{#if items}}has{{/if}}', { items: [] }), '')
})

test('else branch is chosen based on the condition', () => {
  assert.equal(processConditionals('{{#if x}}Y{{else}}N{{/if}}', { x: true }), 'Y')
  assert.equal(processConditionals('{{#if x}}Y{{else}}N{{/if}}', { x: false }), 'N')
})

test('string equality and inequality', () => {
  assert.equal(processConditionals("{{#if sev == 'high'}}!{{/if}}", { sev: 'high' }), '!')
  assert.equal(processConditionals("{{#if sev == 'high'}}!{{/if}}", { sev: 'low' }), '')
  assert.equal(processConditionals("{{#if sev != 'low'}}!{{/if}}", { sev: 'high' }), '!')
})

test('numeric comparison (number field and numeric-string field)', () => {
  assert.equal(processConditionals('{{#if count > 0}}some{{/if}}', { count: 3 }), 'some')
  assert.equal(processConditionals('{{#if count > 0}}some{{/if}}', { count: 0 }), '')
  assert.equal(processConditionals('{{#if score >= 5}}pass{{/if}}', { score: '7' }), 'pass')
})

test('nested if blocks resolve correctly', () => {
  const tpl = '{{#if a}}A{{#if b}}B{{/if}}{{/if}}'
  assert.equal(processConditionals(tpl, { a: true, b: true }), 'AB')
  assert.equal(processConditionals(tpl, { a: true, b: false }), 'A')
  assert.equal(processConditionals(tpl, { a: false, b: true }), '')
})
