// Comment panel for report findings and sections.

import { useState, useRef, useEffect } from 'react'

const formatTime = (ts) => {
  const d = new Date(ts)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

export default function CommentPanel({ itemKey, open, comments, onAddComment, onToggleResolve, onDeleteComment, currentUserId, onRequestClose, onClosed, isReadOnly }) {
  const [newComment, setNewComment] = useState('')
  const [mounted, setMounted] = useState(false)
  const closingRef = useRef(false)
  const threadComments = comments[itemKey] || []
  const openCount = threadComments.filter(c => !c.resolved).length
  const resolvedCount = threadComments.filter(c => c.resolved).length
  const [showResolved, setShowResolved] = useState(false)

  // Trigger expand on mount
  useEffect(() => {
    requestAnimationFrame(() => setMounted(true))
  }, [])

  // When open becomes false, start close + safety fallback
  useEffect(() => {
    if (!open && mounted && !closingRef.current) {
      closingRef.current = true
      const timer = setTimeout(() => onClosed(), 350)
      return () => clearTimeout(timer)
    }
  }, [open, mounted, onClosed])

  const isExpanded = mounted && open

  return (
    <div
      className={`flex-shrink-0 overflow-hidden transition-all duration-300 ease-out ${isExpanded ? 'w-80' : 'w-0'}`}
      onTransitionEnd={() => { if (!isExpanded && mounted) onClosed() }}
    >
      <div className="w-80 bg-surface border border-border rounded-xl overflow-hidden flex flex-col max-h-[500px]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between flex-shrink-0 min-h-[52px]">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-text">Comments</h3>
            {openCount > 0 && (
              <span className="text-xs font-medium px-1.5 py-0.5 rounded-full bg-lavender/15 text-lavender">{openCount}</span>
            )}
          </div>
          <button onClick={onRequestClose} className="p-1.5 rounded-lg text-text-muted hover:text-text hover:bg-hover transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable comment list */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {threadComments.filter(c => !c.resolved).map(c => (
            <div key={c.id} className="px-4 py-3 border-b border-border">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-lavender/15 text-lavender text-[10px] font-bold flex items-center justify-center flex-shrink-0">
                    {c.author.charAt(0)}
                  </span>
                  <span className="text-sm font-medium text-text truncate">{c.author}</span>
                </div>
                <span className="text-xs text-text-muted flex-shrink-0">{formatTime(c.timestamp)}</span>
              </div>
              <p className="text-sm text-text-muted leading-relaxed ml-7">{c.text}</p>
              {!isReadOnly && (
              <div className="ml-7 mt-1.5 flex items-center gap-3">
                <button
                  onClick={() => onToggleResolve(itemKey, c.id)}
                  className="text-xs text-text-muted hover:text-success transition-colors"
                >
                  Resolve
                </button>
                {c.authorId === currentUserId && (
                  <button
                    onClick={() => onDeleteComment(itemKey, c.id)}
                    className="text-xs text-text-muted hover:text-error transition-colors"
                  >
                    Delete
                  </button>
                )}
              </div>
              )}
            </div>
          ))}

          {openCount === 0 && (
            <div className="px-4 py-6 text-center">
              <p className="text-sm text-text-muted">No open comments</p>
            </div>
          )}

          {/* Resolved section */}
          {resolvedCount > 0 && (
            <div className="border-t border-border">
              <button
                onClick={() => setShowResolved(!showResolved)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-sm text-text-muted hover:text-text transition-colors"
              >
                <span>{resolvedCount} resolved</span>
                <svg className={`w-3.5 h-3.5 transition-transform ${showResolved ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {showResolved && threadComments.filter(c => c.resolved).map(c => (
                <div key={c.id} className="px-4 py-2.5 border-t border-border opacity-60">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-5 h-5 rounded-full bg-success/15 text-success flex items-center justify-center flex-shrink-0">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </span>
                    <span className="text-sm font-medium text-text truncate">{c.author}</span>
                    <span className="text-xs text-text-muted ml-auto flex-shrink-0">{formatTime(c.timestamp)}</span>
                  </div>
                  <p className="text-sm text-text-muted leading-relaxed ml-7 line-through">{c.text}</p>
                  {!isReadOnly && (
                  <div className="ml-7 mt-1.5 flex items-center gap-3">
                    <button
                      onClick={() => onToggleResolve(itemKey, c.id)}
                      className="text-xs text-text-muted hover:text-lavender transition-colors"
                    >
                      Unresolve
                    </button>
                    {c.authorId === currentUserId && (
                      <button
                        onClick={() => onDeleteComment(itemKey, c.id)}
                        className="text-xs text-text-muted hover:text-error transition-colors"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Add comment input */}
        {!isReadOnly && (
        <div className="border-t border-border px-4 py-3 flex-shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newComment.trim()) {
                  onAddComment(itemKey, newComment.trim())
                  setNewComment('')
                }
              }}
              placeholder="Leave a comment..."
              className="flex-1 text-sm bg-bg border border-border rounded-lg px-3 py-2 text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
            />
            <button
              onClick={() => {
                if (newComment.trim()) {
                  onAddComment(itemKey, newComment.trim())
                  setNewComment('')
                }
              }}
              disabled={!newComment.trim()}
              className="p-2 rounded-lg text-lavender hover:bg-lavender/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>
        )}
      </div>
    </div>
  )
}
