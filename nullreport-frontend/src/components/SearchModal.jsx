import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import { search } from '../services/search'
import { getSettings } from '../services/settings'

function SearchModal({ isOpen, onClose }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState({ reports: [], findings: [], findingTemplates: [], reportTemplates: [] })
  const [loading, setLoading] = useState(false)
  const [statusColors, setStatusColors] = useState({})
  const [statusLabels, setStatusLabels] = useState({})
  const [severityColors, setSeverityColors] = useState({})
  const navigate = useNavigate()
  const debounceRef = useRef(null)
  const inputRef = useRef(null)

  // Load settings for dynamic colors
  useEffect(() => {
    if (!isOpen) return
    getSettings().then(settings => {
      if (settings.reportStatuses?.length) {
        const colors = {}
        const labels = {}
        settings.reportStatuses.forEach(s => {
          colors[s.key] = s.color
          labels[s.key] = s.label
        })
        setStatusColors(colors)
        setStatusLabels(labels)
      }
      if (settings.severityColors?.length) {
        const colors = {}
        settings.severityColors.forEach(s => { colors[s.key] = s.color })
        setSeverityColors(colors)
      }
    }).catch(() => {})
  }, [isOpen])

  // Fetch results
  const fetchResults = useCallback(async (q) => {
    setLoading(true)
    try {
      const data = await search(q)
      setResults(data)
    } catch {
      setResults({ reports: [], findings: [], findingTemplates: [], reportTemplates: [] })
    } finally {
      setLoading(false)
    }
  }, [])

  // Load recent items when modal opens
  useEffect(() => {
    if (isOpen) {
      fetchResults('')
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [isOpen, fetchResults])

  // Reset state only after closing animation finishes
  useEffect(() => {
    if (!visible) {
      setQuery('')
      setResults({ reports: [], findings: [], findingTemplates: [], reportTemplates: [] })
    }
  }, [visible])

  // Debounce query changes
  useEffect(() => {
    if (!isOpen) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchResults(query), 300)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [query, isOpen, fetchResults])

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  const hasResults = results.reports.length > 0 || results.findings.length > 0 || results.findingTemplates.length > 0 || results.reportTemplates.length > 0
  const totalCount = results.reports.length + results.findings.length + results.findingTemplates.length + results.reportTemplates.length

  const handleSelect = (type, item) => {
    onClose()
    if (type === 'report') {
      navigate(`/reports/${item.id}`)
    } else if (type === 'finding') {
      navigate(`/reports/${item.reportId}`)
    } else if (type === 'findingTemplate') {
      navigate('/templates#findings')
    } else if (type === 'reportTemplate') {
      navigate('/templates#reports')
    }
  }

  const defaultStatusColors = { draft: '#8B5CF6', review: '#F59E0B', complete: '#10B981' }
  const defaultStatusLabels = { draft: 'Draft', review: 'In Review', complete: 'Complete' }
  const getStatusColor = (status) => statusColors[status] || defaultStatusColors[status] || '#6B7280'
  const getStatusLabel = (status) => statusLabels[status] || defaultStatusLabels[status] || status

  const defaultSeverityColors = { critical: '#EF4444', high: '#F97316', medium: '#EAB308', low: '#22C55E', info: '#3B82F6' }
  const getSeverityColor = (severity) => severityColors[severity] || defaultSeverityColors[severity] || '#6B7280'

  if (!visible) return null

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4 pointer-events-none">
        <div
          className={`w-full max-w-xl bg-surface border border-border rounded-xl shadow-lg overflow-hidden pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >
          {/* Search Input */}
          <div className="flex items-center gap-3 px-4 py-4 border-b border-border">
            <SearchIcon className="w-5 h-5 text-text-muted shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reports, findings, templates..."
              className="flex-1 bg-transparent text-text placeholder:text-text-muted focus:outline-none"
              autoFocus
            />
            {loading && (
              <div className="w-4 h-4 border-2 border-lavender/30 border-t-lavender rounded-full animate-spin shrink-0" />
            )}
            <kbd className="hidden sm:flex items-center gap-1 px-2 py-1 bg-hover rounded-md text-xs text-text-muted">
              ESC
            </kbd>
          </div>

          {/* Results */}
          <div className="max-h-[60vh] overflow-y-auto min-h-[120px]">
            {!hasResults && !loading && query ? (
              <div className="px-4 py-8 text-center text-text-muted">
                No results found for "{query}"
              </div>
            ) : !hasResults && loading && query ? (
              <div className="px-4 py-8 text-center text-text-muted">
                Searching...
              </div>
            ) : !hasResults && loading ? (
              <div className="px-4 py-8 flex justify-center">
                <div className="w-5 h-5 border-2 border-lavender/30 border-t-lavender rounded-full animate-spin" />
              </div>
            ) : hasResults ? (
              <div className="py-2">
                {/* Reports */}
                {results.reports.length > 0 && (
                  <ResultSection
                    title="Reports"
                    items={results.reports}
                    onSelect={(item) => handleSelect('report', item)}
                    renderItem={(item) => (
                      <>
                        <ReportIcon className="w-4 h-4 text-text-muted shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-text truncate">{item.title}</p>
                          <p className="text-xs text-text-muted">{item.client}</p>
                        </div>
                        <span
                          className="px-2 py-0.5 rounded-md text-xs font-medium"
                          style={{ backgroundColor: `${getStatusColor(item.status)}1A`, color: getStatusColor(item.status) }}
                        >
                          {getStatusLabel(item.status)}
                        </span>
                      </>
                    )}
                  />
                )}

                {/* Findings */}
                {results.findings.length > 0 && (
                  <ResultSection
                    title="Findings"
                    items={results.findings}
                    onSelect={(item) => handleSelect('finding', item)}
                    renderItem={(item) => {
                      const color = getSeverityColor(item.severity)
                      return (
                        <>
                          <FindingIcon className="w-4 h-4 text-text-muted shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-text truncate">{item.title}</p>
                            <p className="text-xs text-text-muted truncate">{item.reportTitle}</p>
                          </div>
                          <span
                            className="px-2 py-0.5 rounded-md text-xs font-medium capitalize"
                            style={{ backgroundColor: `${color}1A`, color }}
                          >
                            {item.severity}
                          </span>
                        </>
                      )
                    }}
                  />
                )}

                {/* Finding Templates */}
                {results.findingTemplates.length > 0 && (
                  <ResultSection
                    title="Finding Templates"
                    items={results.findingTemplates}
                    onSelect={(item) => handleSelect('findingTemplate', item)}
                    renderItem={(item) => (
                      <>
                        <FindingIcon className="w-4 h-4 text-text-muted shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-text truncate">{item.title}</p>
                          <p className="text-xs text-text-muted">{item.category}</p>
                        </div>
                      </>
                    )}
                  />
                )}

                {/* Report Templates */}
                {results.reportTemplates.length > 0 && (
                  <ResultSection
                    title="Report Templates"
                    items={results.reportTemplates}
                    onSelect={(item) => handleSelect('reportTemplate', item)}
                    renderItem={(item) => (
                      <>
                        <TemplateIcon className="w-4 h-4 text-text-muted shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-text truncate">{item.title}</p>
                          {item.description && <p className="text-xs text-text-muted truncate">{item.description}</p>}
                        </div>
                      </>
                    )}
                  />
                )}
              </div>
            ) : null}
          </div>

          {/* Footer */}
          {(hasResults || query) && (
            <div className="px-4 py-3 border-t border-border bg-hover/50">
              <p className="text-xs text-text-muted">
                {query ? `${totalCount} result${totalCount !== 1 ? 's' : ''}` : 'Start typing to search'}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function ResultSection({ title, items, onSelect, renderItem }) {
  return (
    <div className="mb-2">
      <div className="px-4 py-2">
        <h3 className="text-xs font-medium text-text-muted uppercase tracking-wide">{title}</h3>
      </div>
      {items.map((item) => (
        <button
          key={item.id}
          onClick={() => onSelect(item)}
          className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-hover transition-colors text-left"
        >
          {renderItem(item)}
        </button>
      ))}
    </div>
  )
}

// Icons
const SearchIcon = ({ className }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
  </svg>
)

const ReportIcon = ({ className }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
)

const FindingIcon = ({ className }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
  </svg>
)

const TemplateIcon = ({ className }) => (
  <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
  </svg>
)

export default SearchModal
