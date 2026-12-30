import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import Button from './ui/Button'

function NewReportModal({ isOpen, onClose, onCreate, existingClients = [], reportTemplates = [] }) {
  const navigate = useNavigate()
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const [title, setTitle] = useState('')
  const [client, setClient] = useState('')
  const [isNewClient, setIsNewClient] = useState(false)
  const [newClientName, setNewClientName] = useState('')
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false)
  const [clientSearch, setClientSearch] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [templateDropdownOpen, setTemplateDropdownOpen] = useState(false)

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setTitle('')
      setClient('')
      setIsNewClient(false)
      setNewClientName('')
      setTemplateId('')
    }
  }, [isOpen])

  // Close on Escape
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleEscape)
      return () => document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen, onClose])

  const handleSubmit = (e) => {
    e.preventDefault()
    const finalClient = isNewClient ? newClientName : client
    if (!title.trim() || !finalClient.trim() || !templateId) return

    onCreate({
      title: title.trim(),
      client: finalClient.trim(),
      templateId,
    })
    onClose()
  }

  const handleClientSelect = (selectedClient) => {
    if (selectedClient === '__new__') {
      setIsNewClient(true)
      setClient('')
    } else {
      setIsNewClient(false)
      setClient(selectedClient)
    }
    setClientDropdownOpen(false)
  }

  const isValid = title.trim() && (isNewClient ? newClientName.trim() : client) && templateId

  if (!visible) return null

  return createPortal(
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          className={`w-full max-w-md bg-surface border border-border rounded-xl shadow-lg pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-border">
            <h2 className="text-lg font-semibold text-text">New Report</h2>
          </div>

          {reportTemplates.length === 0 ? (
            <>
              <div className="px-6 py-5">
                <p className="text-sm text-text-muted">You need a DOCX template before creating a report.</p>
              </div>
              <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-border">
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button onClick={() => { onClose(); navigate('/templates#reports') }}>
                  Go to Templates
                </Button>
              </div>
            </>
          ) : (
            <>
              {/* Form */}
              <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
                {/* Title */}
                <div>
                  <label className="block text-sm font-medium text-text mb-2">
                    Report Title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Q4 2024 Security Assessment"
                    className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                    autoFocus
                  />
                </div>

                {/* Client */}
                <div>
                  <label className="block text-sm font-medium text-text mb-2">
                    Client
                  </label>
                  {isNewClient ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newClientName}
                        onChange={(e) => setNewClientName(e.target.value)}
                        placeholder="Enter client name"
                        className="flex-1 h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setIsNewClient(false)
                          setNewClientName('')
                        }}
                        className="h-11 px-3 text-text-muted hover:text-text transition-colors"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setClientDropdownOpen(!clientDropdownOpen)}
                        className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-left flex items-center justify-between hover:border-lavender/50 transition-colors"
                      >
                        <span className={client ? 'text-text' : 'text-text-muted'}>
                          {client || 'Select a client'}
                        </span>
                        <svg className={`w-4 h-4 text-text-muted transition-transform ${clientDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      {clientDropdownOpen && (() => {
                        const filtered = existingClients.filter(c => c.toLowerCase().includes(clientSearch.trim().toLowerCase()))
                        return (
                        <>
                          <div className="fixed inset-0 z-[55]" onClick={() => { setClientDropdownOpen(false); setClientSearch('') }} />
                          <div className="absolute left-0 right-0 mt-1 bg-surface border border-border rounded-xl shadow-lg z-[60] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleClientSelect('__new__')}
                              className="w-full px-4 py-2.5 text-sm text-left text-lavender hover:bg-hover transition-colors flex items-center gap-2"
                            >
                              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                              </svg>
                              Add new client
                            </button>
                            {existingClients.length > 0 && (
                              <>
                                <div className="border-t border-border" />
                                {existingClients.length > 5 && (
                                  <div className="p-2 border-b border-border">
                                    <input
                                      type="text"
                                      value={clientSearch}
                                      onChange={(e) => setClientSearch(e.target.value)}
                                      placeholder="Search clients…"
                                      autoFocus
                                      className="w-full px-2.5 py-1.5 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender"
                                    />
                                  </div>
                                )}
                                <div className="max-h-48 overflow-y-auto">
                                  {filtered.length === 0 ? (
                                    <p className="px-4 py-2.5 text-sm text-text-muted">No matches</p>
                                  ) : filtered.map((c) => (
                                    <button
                                      key={c}
                                      type="button"
                                      onClick={() => handleClientSelect(c)}
                                      title={c}
                                      className={`w-full px-4 py-2.5 text-sm text-left truncate transition-colors ${
                                        client === c ? 'bg-hover text-text' : 'text-text hover:bg-hover'
                                      }`}
                                    >
                                      {c}
                                    </button>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </>
                        )
                      })()}
                    </div>
                  )}
                </div>

                {/* Template */}
                <div>
                  <label className="block text-sm font-medium text-text mb-2">
                    Template
                  </label>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setTemplateDropdownOpen(!templateDropdownOpen)}
                      className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-left flex items-center justify-between hover:border-lavender/50 transition-colors"
                    >
                      <span className={templateId ? 'text-text' : 'text-text-muted'}>
                        {reportTemplates.find(t => t.id === templateId)?.title || 'Select a template'}
                      </span>
                      <svg className={`w-4 h-4 text-text-muted transition-transform ${templateDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </button>

                    {templateDropdownOpen && (
                      <>
                        <div className="fixed inset-0 z-[55]" onClick={() => setTemplateDropdownOpen(false)} />
                        <div className="absolute left-0 right-0 mt-1 bg-surface border border-border rounded-xl shadow-lg z-[60] max-h-52 overflow-hidden">
                          <div className="overflow-y-auto max-h-52">
                            {reportTemplates.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => { setTemplateId(t.id); setTemplateDropdownOpen(false) }}
                                className={`w-full px-4 py-2.5 text-sm text-left transition-colors ${
                                  templateId === t.id ? 'bg-hover text-text' : 'text-text hover:bg-hover'
                                }`}
                              >
                                {t.title}
                              </button>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </form>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button onClick={handleSubmit} disabled={!isValid}>
                  Create Report
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </>,
    document.body
  )
}

export default NewReportModal
