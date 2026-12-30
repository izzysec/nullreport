import { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import Button from './ui/Button'
import { useToast } from './ui/Toast'
import { getAllReports } from '../services/reports'

function DuplicateFindingModal({ isOpen, onClose, reportId, itemTitle, label = 'finding', onDuplicate }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(false)
  const [selectedReport, setSelectedReport] = useState(null)
  const [duplicating, setDuplicating] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setLoading(true)
      getAllReports()
        .then(setReports)
        .catch(err => { console.error('Failed to load reports:', err); toast.error('Failed to load reports') })
        .finally(() => setLoading(false))
    } else {
      setQuery('')
      setSelectedReport(null)
    }
  }, [isOpen])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  const filtered = useMemo(() => {
    const available = reports.filter(r => r.id !== reportId)
    const q = query.toLowerCase().trim()
    if (!q) return available
    return available.filter(r =>
      r.title.toLowerCase().includes(q) || (r.client && r.client.toLowerCase().includes(q))
    )
  }, [query, reports, reportId])

  const handleDuplicate = async () => {
    if (!selectedReport || !onDuplicate) return
    setDuplicating(true)
    try {
      await onDuplicate(selectedReport.id)
      toast.success(`${label.charAt(0).toUpperCase() + label.slice(1)} duplicated to "${selectedReport.title}"`)
      onClose()
    } catch (err) {
      toast.error(err.message || `Failed to duplicate ${label}`)
    } finally {
      setDuplicating(false)
    }
  }

  if (!visible) return null

  return createPortal(
    <>
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />

      <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 pointer-events-none">
        <div
          className={`w-full max-w-2xl bg-surface border border-border rounded-xl shadow-lg overflow-hidden pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-border">
            <p className="text-sm font-medium text-text">Duplicate {label} to another report</p>
            {itemTitle && <p className="text-xs text-text-muted mt-0.5 truncate">{itemTitle}</p>}
          </div>

          {/* Search */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
            <svg className="w-5 h-5 text-text-muted shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reports by title or client..."
              className="flex-1 bg-transparent text-text placeholder:text-text-muted focus:outline-none text-sm"
              autoFocus
            />
          </div>

          {/* Report List */}
          <div className="max-h-[50vh] overflow-y-auto">
            {loading ? (
              <div className="px-4 py-8 flex justify-center">
                <div className="w-6 h-6 border-2 border-lavender border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-4 py-8 text-center text-text-muted text-sm">
                {query ? `No reports found for "${query}"` : 'No other reports available'}
              </div>
            ) : (
              <div className="py-1">
                {filtered.map(report => {
                  const isSelected = selectedReport?.id === report.id
                  return (
                    <button
                      key={report.id}
                      onClick={() => setSelectedReport(isSelected ? null : report)}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 transition-colors text-left ${
                        isSelected ? 'bg-lavender/10' : 'hover:bg-hover'
                      }`}
                    >
                      <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'border-lavender bg-lavender'
                          : 'border-border'
                      }`}>
                        {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-text truncate">{report.title}</p>
                        {report.client && (
                          <p className="text-xs text-text-muted truncate">{report.client}</p>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border bg-hover/50">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button onClick={handleDuplicate} disabled={!selectedReport || duplicating}>
              {duplicating ? 'Duplicating...' : 'Duplicate'}
            </Button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

export default DuplicateFindingModal
