import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import Button from './ui/Button'

function NewFindingTemplateModal({ isOpen, onClose, onCreate, existingCategories = [] }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [isNewCategory, setIsNewCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [description, setDescription] = useState('')
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false)

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      setTitle('')
      setCategory('')
      setIsNewCategory(false)
      setNewCategoryName('')
      setDescription('')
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
    const finalCategory = isNewCategory ? newCategoryName : category
    if (!title.trim() || !finalCategory.trim()) return

    onCreate({
      title: title.trim(),
      category: finalCategory.trim(),
      description: description.trim(),
    })
    onClose()
  }

  const handleCategorySelect = (selectedCategory) => {
    if (selectedCategory === '__new__') {
      setIsNewCategory(true)
      setCategory('')
    } else {
      setIsNewCategory(false)
      setCategory(selectedCategory)
    }
    setCategoryDropdownOpen(false)
  }

  const isValid = title.trim() && (isNewCategory ? newCategoryName.trim() : category)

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
            <h2 className="text-lg font-semibold text-text">New Finding Template</h2>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
            {/* Title */}
            <div>
              <label className="block text-sm font-medium text-text mb-2">
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., SQL Injection"
                className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                autoFocus
              />
            </div>

            {/* Category */}
            <div>
              <label className="block text-sm font-medium text-text mb-2">
                Category
              </label>
              {isNewCategory ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Enter category name"
                    className="flex-1 h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewCategory(false)
                      setNewCategoryName('')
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
                    onClick={() => setCategoryDropdownOpen(!categoryDropdownOpen)}
                    className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-left flex items-center justify-between hover:border-lavender/50 transition-colors"
                  >
                    <span className={category ? 'text-text' : 'text-text-muted'}>
                      {category || 'Select a category'}
                    </span>
                    <svg className={`w-4 h-4 text-text-muted transition-transform ${categoryDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {categoryDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-[55]" onClick={() => setCategoryDropdownOpen(false)} />
                      <div className="absolute left-0 right-0 mt-1 bg-surface border border-border rounded-xl shadow-lg z-[60] max-h-52 overflow-hidden">
                        <div className="overflow-y-auto max-h-52">
                          <button
                            type="button"
                            onClick={() => handleCategorySelect('__new__')}
                            className="w-full px-4 py-2.5 text-sm text-left text-lavender hover:bg-hover transition-colors flex items-center gap-2"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                            Add new category
                          </button>
                          {existingCategories.length > 0 && (
                            <>
                              <div className="border-t border-border" />
                              {existingCategories.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => handleCategorySelect(c)}
                                  className={`w-full px-4 py-2.5 text-sm text-left transition-colors ${
                                    category === c ? 'bg-hover text-text' : 'text-text hover:bg-hover'
                                  }`}
                                >
                                  {c}
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-text mb-2">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief description of the finding..."
                rows={3}
                className="w-full px-4 py-3 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors resize-none"
              />
            </div>
          </form>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={!isValid}>
              Create Template
            </Button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

export default NewFindingTemplateModal
