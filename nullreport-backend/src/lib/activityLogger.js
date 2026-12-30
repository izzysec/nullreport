// Activity logging for the per-report history feed.
//
// Every write route calls logActivity() after a change. The event is stored
// (or coalesced into a recent matching one) and pushed to everyone viewing the
// report over the WebSocket. Failures are logged and swallowed so a history
// write can never break the request that triggered it.

import { broadcast } from '../routes/ws.js'
import { isCoalescable, mergeCoalescedMeta, coalesceField, COALESCE_WINDOW_MS } from './coalesce.js'

function toPayload(event) {
  return {
    id: event.id,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    targetName: event.targetName,
    meta: JSON.parse(event.meta || '{}'),
    createdAt: event.createdAt,
    actor: { id: event.actorId, name: event.actorName },
  }
}

export async function logActivity(prisma, { reportId, actorId, action, targetType, targetId, targetName, meta }) {
  try {
    const user = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } })
    const actorName = user?.name || 'Unknown'

    let event
    // Coalesce a repeat of the same action on the same target by the same actor
    // within the window: bump the existing event's timestamp + merge its meta
    // instead of adding a new row.
    if (isCoalescable(action)) {
      const since = new Date(Date.now() - COALESCE_WINDOW_MS)
      const field = coalesceField(action, meta || {})
      const recents = await prisma.activityEvent.findMany({
        where: { reportId, actorId, action, targetId: targetId || null, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
      })
      // Field-scoped edits (finding.edited) match the same field; value changes
      // (cvss/severity) aren't field-scoped and match any recent one.
      const recent = recents.find(r => {
        if (field === null) return true
        try { return JSON.parse(r.meta || '{}').field === field } catch { return false }
      })
      if (recent) {
        const merged = mergeCoalescedMeta(action, JSON.parse(recent.meta || '{}'), meta || {})
        event = await prisma.activityEvent.update({
          where: { id: recent.id },
          data: { meta: JSON.stringify(merged), createdAt: new Date(), targetName: targetName || recent.targetName, actorName },
        })
      }
    }

    if (!event) {
      event = await prisma.activityEvent.create({
        data: {
          reportId,
          actorId,
          actorName,
          action,
          targetType,
          targetId: targetId || null,
          targetName: targetName || null,
          meta: meta ? JSON.stringify(meta) : '{}',
        },
      })
    }

    // Same id when coalesced, so the client upserts it in place.
    broadcast(reportId, { type: 'activity', event: toPayload(event) })
  } catch (err) {
    console.error('Failed to log activity:', err)
  }
}
