function formatEventText(event) {
  const name = event.actor?.name || 'Someone'
  const target = event.targetName ? `“${event.targetName}”` : ''
  const meta = event.meta || {}

  switch (event.action) {
    case 'report.created':
      return <>{name} created this report</>
    case 'report.renamed':
      return <>{name} renamed report to {target}</>
    case 'report.status_changed':
      return <>{name} changed status from {meta.from} to {meta.to}</>
    case 'report.assignees_changed':
      return <>{name} updated assignees ({meta.assignees?.join(', ') || ''})</>
    case 'finding.created':
      return <>{name} added finding {target}</>
    case 'finding.edited':
      return <>{name} edited the {meta.field || 'content'} of finding {target}</>
    case 'finding.deleted':
      return <>{name} deleted finding {target}</>
    case 'finding.duplicated':
      return <>{name} duplicated finding {target}</>
    case 'finding.renamed':
      return <>{name} renamed finding {meta.oldName ? `“${meta.oldName}”` : ''} → {target}</>
    case 'finding.severity_changed':
      return <>{name} changed severity of {target} from {meta.from} to {meta.to}</>
    case 'finding.cvss_changed':
      return <>{name} changed CVSS score of {target} from {meta.from || 'none'} to {meta.to || 'none'}</>
    case 'findings.reordered':
      return <>{name} reordered {meta.count || ''} findings</>
    case 'section.created':
      return <>{name} added section {target}</>
    case 'section.edited':
      return <>{name} edited section {target}</>
    case 'section.renamed':
      return <>{name} renamed section {meta.oldName ? `“${meta.oldName}”` : ''} → {target}</>
    case 'section.deleted':
      return <>{name} deleted section {target}</>
    case 'comment.created':
      return <>{name} commented on {meta.on || 'item'} {target}</>
    case 'comment.resolved':
      return <>{name} resolved a comment</>
    case 'comment.reopened':
      return <>{name} reopened a comment</>
    default:
      return <>{name} updated this report</>
  }
}

function timeAgo(dateStr) {
  const now = new Date()
  const date = new Date(dateStr)
  const seconds = Math.floor((now - date) / 1000)

  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString()
}

// Bucket an event into a day heading: Today / Yesterday / a readable date.
function dateBucket(dateStr) {
  const d = new Date(dateStr)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfYesterday = new Date(startOfToday)
  startOfYesterday.setDate(startOfYesterday.getDate() - 1)
  if (d >= startOfToday) return 'Today'
  if (d >= startOfYesterday) return 'Yesterday'
  return d.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  })
}

// Events arrive newest-first; collapse consecutive same-day events into groups.
function groupByDay(events) {
  const groups = []
  for (const event of events) {
    const label = dateBucket(event.createdAt)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(event)
    else groups.push({ label, items: [event] })
  }
  return groups
}

export default function ActivityTab({ events, loading, hasMore, onLoadMore }) {
  if (loading && events.length === 0) {
    return (
      <div className="flex items-center justify-center py-16 text-text-muted">
        <svg className="animate-spin h-5 w-5 mr-2" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        Loading activity...
      </div>
    )
  }

  if (events.length === 0) {
    return (
      <div className="text-center py-16 text-text-muted">
        <svg className="mx-auto h-12 w-12 mb-3 opacity-40" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
        </svg>
        <p className="text-sm">No activity yet</p>
        <p className="text-xs mt-1 opacity-60">Changes to this report will appear here</p>
      </div>
    )
  }

  const groups = groupByDay(events)

  return (
    <div>
      {groups.map((group) => (
        <section key={group.label} className="mb-7 last:mb-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-muted mb-3 pl-7">
            {group.label}
          </h3>

          <div className="relative pl-7">
            {/* Timeline line through the dots */}
            <div className="absolute left-[5px] top-2 bottom-2 w-px bg-border" />

            {group.items.map((event) => (
              <div key={event.id} className="relative pb-3.5 last:pb-1">
                {/* Timeline dot */}
                <div className="absolute -left-7 top-2.5 w-[11px] h-[11px] rounded-full bg-surface border-2 border-lavender" />

                <div className="flex items-start gap-3 -mx-2 px-2 py-1.5 rounded-lg hover:bg-hover/60 transition-colors">
                  {/* Avatar initial */}
                  <div className="flex-shrink-0 w-7 h-7 rounded-full bg-lavender/15 text-lavender text-xs font-medium flex items-center justify-center">
                    {(event.actor?.name || '?')[0].toUpperCase()}
                  </div>

                  {/* Text on the left, time pinned to the right edge */}
                  <div className="flex-1 min-w-0 flex items-start justify-between gap-4">
                    <p className="text-sm text-text leading-snug">
                      {formatEventText(event)}
                    </p>
                    <time
                      className="flex-shrink-0 text-xs text-text-muted whitespace-nowrap mt-0.5"
                      title={new Date(event.createdAt).toLocaleString()}
                    >
                      {timeAgo(event.createdAt)}
                    </time>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {hasMore && (
        <button
          onClick={onLoadMore}
          disabled={loading}
          className="mt-1 ml-7 text-sm text-lavender hover:text-lavender/80 transition-colors disabled:opacity-50"
        >
          {loading ? 'Loading...' : 'Load older activity'}
        </button>
      )}
    </div>
  )
}
