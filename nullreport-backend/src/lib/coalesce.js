// Activity coalescing: collapse repeated occurrences of the same action by the
// same actor on the same target within a time window into ONE freshly-stamped
// event, instead of spamming the feed with a row per save/keystroke-batch.

export const COALESCE_WINDOW_MS = 30 * 60 * 1000 // 30 minutes

const COALESCABLE = new Set([
  'finding.edited',
  'section.edited',
  'finding.cvss_changed',
  'finding.severity_changed',
])

export function isCoalescable(action) {
  return COALESCABLE.has(action)
}

// A second key (beyond report+actor+action+target) that a coalesced event must
// also match — so finding.edited coalesces PER FIELD ("edited the Description"
// stays separate from "edited the Impact"), not lumped together.
export function coalesceField(action, meta = {}) {
  if (action === 'finding.edited' || action === 'section.edited') return meta.field ?? null
  return null
}

// Merge the meta of an existing event with an incoming one of the same action.
export function mergeCoalescedMeta(action, existing = {}, incoming = {}) {
  switch (action) {
    case 'finding.cvss_changed':
    case 'finding.severity_changed':
      // Keep the ORIGINAL "from", advance to the LATEST "to" — so 9.1->4.4->6.8
      // collapses to a single 9.1 -> 6.8.
      return { from: existing.from ?? incoming.from, to: incoming.to }
    default:
      // Edit events carry a single { field }; the latest wins (same field).
      return incoming
  }
}
