import { useEffect, useState } from 'react'

// Renders the editor's autosave state in a single, always-visible label so
// users never wonder whether their work is safe. Three states:
//   saving           — actively writing to the server
//   error            — last save failed; clickable to retry
//   saved (default)  — quiet "All changes saved · X ago", or just
//                      "All changes saved" before the timestamp ticks past
//                      a useful threshold.
export default function SaveIndicator({ status, lastSavedAt, onRetry }) {
  // Re-render every 30s so "X seconds ago" stays current.
  const [, tick] = useState(0)
  useEffect(() => {
    if (!lastSavedAt) return
    const t = setInterval(() => tick(n => n + 1), 30000)
    return () => clearInterval(t)
  }, [lastSavedAt])

  if (status === 'saving') {
    return (
      <span className="flex items-center gap-1.5 text-xs text-text-muted">
        <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        Saving…
      </span>
    )
  }

  if (status === 'error') {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="flex items-center gap-1.5 text-xs text-error hover:underline"
        title="Click to retry"
      >
        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        Save failed — retry
      </button>
    )
  }

  return (
    <span className="flex items-center gap-1.5 text-xs text-text-muted">
      <svg className="w-3 h-3 text-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
      </svg>
      All changes saved{lastSavedAt ? ` · ${formatAgo(lastSavedAt)}` : ''}
    </span>
  )
}

function formatAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}
