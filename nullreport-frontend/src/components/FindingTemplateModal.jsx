import { useState, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import Button from './ui/Button'
import { useToast } from './ui/Toast'
import { getAllTemplates } from '../services/findingTemplates'

function FindingTemplateModal({ isOpen, onClose, onAdd, findingFields }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState([])
  const [includeEmpty, setIncludeEmpty] = useState(false)
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(false)

  // Load templates from API when modal opens
  useEffect(() => {
    if (isOpen) {
      setLoading(true)
      getAllTemplates()
        .then(setTemplates)
        .catch(err => { console.error('Failed to load templates:', err); toast.error('Failed to load finding templates') })
        .finally(() => setLoading(false))
    } else {
      setQuery('')
      setSelected([])
      setIncludeEmpty(false)
    }
  }, [isOpen])

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  // Group templates by category and filter
  const grouped = useMemo(() => {
    const q = query.toLowerCase().trim()
    const filtered = q
      ? templates.filter(t => t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q))
      : templates

    const groups = {}
    filtered.forEach(t => {
      const cat = t.category || 'Uncategorized'
      if (!groups[cat]) groups[cat] = []
      groups[cat].push(t)
    })
    return groups
  }, [query, templates])

  const toggleSelect = (template) => {
    setSelected(prev =>
      prev.find(t => t.id === template.id)
        ? prev.filter(t => t.id !== template.id)
        : [...prev, template]
    )
  }

  const handleAddSelected = () => {
    const findings = []

    if (includeEmpty) {
      const empty = {
        title: '',
        severity: 'info',
        score: '0.0',
        cvssVector: '',
      }
      // Initialize all finding fields as empty
      for (const ff of findingFields) {
        empty[ff.key] = ''
      }
      findings.push(empty)
    }

    selected.forEach(t => {
      const finding = {
        title: t.title,
        severity: 'info',
        score: '0.0',
        cvssVector: '',
      }
      // Populate from template content, fall back to empty
      for (const ff of findingFields) {
        finding[ff.key] = t.content?.[ff.key] || ''
      }
      findings.push(finding)
    })

    if (findings.length > 0) {
      onAdd(findings)
    }
    onClose()
  }

  const totalSelected = selected.length + (includeEmpty ? 1 : 0)

  if (!visible) return null

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 pointer-events-none">
        <div
          className={`w-full max-w-2xl bg-surface border border-border rounded-xl shadow-lg overflow-hidden pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >
          {/* Search Input */}
          <div className="flex items-center gap-3 px-4 py-4 border-b border-border">
            <svg className="w-5 h-5 text-text-muted shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search finding templates..."
              className="flex-1 bg-transparent text-text placeholder:text-text-muted focus:outline-none"
              autoFocus
            />
            {totalSelected > 0 && (
              <span className="text-xs font-medium text-lavender bg-lavender/10 px-2 py-1 rounded-lg">
                {totalSelected} selected
              </span>
            )}
          </div>

          {/* Results */}
          <div className="max-h-[50vh] overflow-y-auto">
            {/* Empty Finding Option */}
            <button
              onClick={() => setIncludeEmpty(!includeEmpty)}
              className={`w-full flex items-center gap-3 px-4 py-2.5 transition-colors text-left border-b border-border ${
                includeEmpty ? 'bg-lavender/10' : 'hover:bg-hover'
              }`}
            >
              <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                includeEmpty
                  ? 'bg-lavender border-lavender'
                  : 'border-border'
              }`}>
                {includeEmpty && (
                  <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </div>
              <div className="flex-1">
                <p className="text-sm text-text">Empty Finding</p>
                <p className="text-xs text-text-muted">Start from scratch</p>
              </div>
            </button>

            {/* Templates */}
            {loading ? (
              <div className="px-4 py-8 flex justify-center">
                <div className="w-6 h-6 border-2 border-lavender border-t-transparent rounded-full animate-spin" />
              </div>
            ) : Object.keys(grouped).length === 0 ? (
              <div className="px-4 py-8 text-center text-text-muted">
                {query ? `No templates found for "${query}"` : 'No templates yet'}
              </div>
            ) : (
              <div className="py-2">
                {Object.entries(grouped).map(([category, categoryTemplates]) => (
                  <div key={category}>
                    <p className="px-4 py-2 text-xs font-medium text-text-muted uppercase tracking-wide">{category}</p>
                    {categoryTemplates.map((template) => {
                      const isSelected = selected.find(t => t.id === template.id)
                      return (
                        <button
                          key={template.id}
                          onClick={() => toggleSelect(template)}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 transition-colors text-left ${
                            isSelected ? 'bg-lavender/10' : 'hover:bg-hover'
                          }`}
                        >
                          <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                            isSelected
                              ? 'bg-lavender border-lavender'
                              : 'border-border'
                          }`}>
                            {isSelected && (
                              <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-text">{template.title}</p>
                            {template.description && (
                              <p className="text-xs text-text-muted truncate">{template.description}</p>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          {totalSelected > 0 && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-border bg-hover/50">
              <p className="text-sm text-text-muted">
                {totalSelected} selected
              </p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => { setSelected([]); setIncludeEmpty(false) }}>
                  Clear
                </Button>
                <Button onClick={handleAddSelected}>
                  Add
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>,
    document.body
  )
}

export default FindingTemplateModal
