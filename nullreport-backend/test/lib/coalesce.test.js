import { describe, it, expect } from 'vitest'
import { isCoalescable, mergeCoalescedMeta, coalesceField, COALESCE_WINDOW_MS } from '../../src/lib/coalesce.js'

describe('activity coalescing', () => {
  it('uses a 30-minute window', () => {
    expect(COALESCE_WINDOW_MS).toBe(30 * 60 * 1000)
  })

  it('marks edit + repeated-change events as coalescable', () => {
    expect(isCoalescable('finding.edited')).toBe(true)
    expect(isCoalescable('section.edited')).toBe(true)
    expect(isCoalescable('finding.cvss_changed')).toBe(true)
    expect(isCoalescable('finding.severity_changed')).toBe(true)
  })

  it('does NOT coalesce one-off structural events', () => {
    expect(isCoalescable('finding.created')).toBe(false)
    expect(isCoalescable('finding.deleted')).toBe(false)
    expect(isCoalescable('comment.created')).toBe(false)
    expect(isCoalescable('report.created')).toBe(false)
  })

  it('edit events coalesce PER FIELD (the field is part of the match key)', () => {
    expect(coalesceField('finding.edited', { field: 'Description' })).toBe('Description')
    expect(coalesceField('finding.edited', { field: 'Impact' })).toBe('Impact')
    // value changes are not field-scoped — one stream per finding
    expect(coalesceField('finding.cvss_changed', { from: '1', to: '2' })).toBe(null)
  })

  it('edit-event merge just takes the latest meta for that field', () => {
    expect(mergeCoalescedMeta('finding.edited', { field: 'Description' }, { field: 'Description' })).toEqual({ field: 'Description' })
  })

  it('value changes keep the ORIGINAL "from" and advance to the LATEST "to"', () => {
    // 9.1 -> 4.4, then 4.4 -> 6.8 collapses to a single 9.1 -> 6.8
    const merged = mergeCoalescedMeta('finding.cvss_changed', { from: '9.1', to: '4.4' }, { from: '4.4', to: '6.8' })
    expect(merged).toEqual({ from: '9.1', to: '6.8' })
  })

  it('non-coalescable actions just take the incoming meta', () => {
    expect(mergeCoalescedMeta('finding.created', { a: 1 }, { b: 2 })).toEqual({ b: 2 })
  })
})
