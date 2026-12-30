import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useModalAnimation } from '../hooks/useModalAnimation'
import Button from './ui/Button'
import RichTextEditor from './RichTextEditor'

function EditFindingTemplateModal({ isOpen, onClose, onSave, template, existingCategories = [], findingFields: rawFindingFields = [], readOnly = false }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)
  const templateRef = useRef(template)
  if (template) templateRef.current = template
  const activeTemplate = template || templateRef.current
  const findingFields = [...rawFindingFields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [isNewCategory, setIsNewCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [content, setContent] = useState({})
  const [activeTab, setActiveTab] = useState('')
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  // Populate form when template changes
  useEffect(() => {
    if (template && isOpen) {
      setTitle(template.title || '')
      setCategory(template.category || '')
      setIsNewCategory(false)
      setNewCategoryName('')
      setContent(template.content || {})
      setActiveTab(findingFields.length > 0 ? findingFields[0].key : '')
    }
  }, [template, isOpen])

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

  const handleSave = async () => {
    const finalCategory = isNewCategory ? newCategoryName : category
    if (!title.trim() || !finalCategory.trim()) return

    setSaving(true)
    try {
      await onSave({
        title: title.trim(),
        category: finalCategory.trim(),
        content,
      })
    } finally {
      setSaving(false)
    }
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

  const handleContentChange = (fieldKey, html) => {
    setContent(prev => ({ ...prev, [fieldKey]: html }))
  }

  const isValid = title.trim() && (isNewCategory ? newCategoryName.trim() : category)

  if (!visible || !activeTemplate) return null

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
          className={`w-full max-w-4xl max-h-[90vh] bg-surface border border-border rounded-xl shadow-lg pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'} flex flex-col`}
          onClick={(e) => e.stopPropagation()}
          onAnimationEnd={onAnimationEnd}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-border shrink-0">
            <h2 className="text-lg font-semibold text-text">{readOnly ? 'View Template' : activeTemplate?.id ? 'Edit Template' : 'New Template'}</h2>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto min-h-0">
            {/* Metadata Section */}
            <div className="px-6 py-5 space-y-5 border-b border-border">
              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-text mb-2">
                  Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  readOnly={readOnly}
                  placeholder="e.g., SQL Injection"
                  className={`w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors ${readOnly ? 'opacity-70 cursor-default' : ''}`}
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
                      onClick={() => !readOnly && setCategoryDropdownOpen(!categoryDropdownOpen)}
                      className={`w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-left flex items-center justify-between transition-colors ${readOnly ? 'opacity-70 cursor-default' : 'hover:border-lavender/50'}`}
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

            </div>

            {/* Content Fields Section */}
            {findingFields.length > 0 && (
              <div className="px-6 py-5">
                <label className="block text-sm font-medium text-text mb-3">
                  Content Fields
                </label>

                {/* Tabs */}
                <div className="flex items-center gap-1 mb-4 border-b border-border">
                  {findingFields.map((field) => (
                    <button
                      key={field.key}
                      onClick={() => setActiveTab(field.key)}
                      className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === field.key
                          ? 'border-lavender text-lavender'
                          : 'border-transparent text-text-muted hover:text-text'
                      }`}
                    >
                      {field.label}
                    </button>
                  ))}
                </div>

                {/* Rich Text Editor */}
                <div className="h-[300px] border border-border rounded-xl overflow-hidden">
                  <RichTextEditor
                    key={activeTab}
                    content={content[activeTab] || ''}
                    onChange={(html) => handleContentChange(activeTab, html)}
                    placeholder={`Enter ${findingFields.find(f => f.key === activeTab)?.label || 'content'}...`}
                    editable={!readOnly}
                    editorBg="bg-bg"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border shrink-0">
            {readOnly ? (
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            ) : (
              <>
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={!isValid || saving}>
                  {saving ? 'Saving...' : activeTemplate?.id ? 'Save Changes' : 'Create Template'}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

export default EditFindingTemplateModal
