import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import Dropdown from '../components/ui/Dropdown'
import Button from '../components/ui/Button'
import ContextMenu from '../components/ui/ContextMenu'
import ConfirmModal from '../components/ui/ConfirmModal'
import EditFindingTemplateModal from '../components/EditFindingTemplateModal'
import UploadReportTemplateModal from '../components/UploadReportTemplateModal'
import LoadMoreSpinner from '../components/ui/LoadMoreSpinner'
import { useAuth } from '../context/AuthContext'
import { getTemplates, getCategories, createTemplate, updateTemplate, deleteTemplate } from '../services/findingTemplates'
import { getSettings } from '../services/settings'
import { getReportTemplates, uploadReportTemplate, deleteReportTemplate, downloadReportTemplate } from '../services/reportTemplates'
import { useToast } from '../components/ui/Toast'
import { usePermissions } from '../hooks/usePermissions'

function Templates() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const { canCreateFindingTemplate, canEditFindingTemplate, canManageReportTemplates } = usePermissions()
  const isAdmin = user?.role === 'admin'

  const getTabFromHash = () => {
    const hash = location.hash.replace('#', '')
    return hash === 'reports' ? 'reports' : 'findings'
  }

  const [activeTab, setActiveTab] = useState(getTabFromHash)

  // Update tab when hash changes
  useEffect(() => {
    setActiveTab(getTabFromHash())
  }, [location.hash])

  const handleTabChange = (tab) => {
    setActiveTab(tab)
    navigate(`#${tab}`, { replace: true })
  }

  const [viewMode, setViewMode] = useState(() => localStorage.getItem('templatesViewMode') || 'list')
  const [sortBy, setSortBy] = useState('updated')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [openDropdown, setOpenDropdown] = useState(null)

  // Finding templates state
  const [findingTemplates, setFindingTemplates] = useState([])
  const [categoryList, setCategoryList] = useState([])
  const [findingsLoading, setFindingsLoading] = useState(true)
  const [findingsLoadingMore, setFindingsLoadingMore] = useState(false)
  const [findingsHasMore, setFindingsHasMore] = useState(false)
  const findingsNextCursorRef = useRef(null)
  const findingsMountedRef = useRef(false)

  // Report templates state
  const [reportTemplates, setReportTemplates] = useState([])
  const [reportsLoading, setReportsLoading] = useState(true)
  const [showUploadModal, setShowUploadModal] = useState(false)

  // Edit modal state
  const [editingTemplate, setEditingTemplate] = useState(null)
  const [findingFields, setFindingFields] = useState([])

  // Context menu state
  const [contextMenu, setContextMenu] = useState(null)
  const [deleteModal, setDeleteModal] = useState(null)

  const toggleDropdown = (name) => {
    setOpenDropdown(openDropdown === name ? null : name)
  }

  // Fetch finding templates, report templates, and settings
  useEffect(() => {
    loadFindingTemplates()
    loadReportTemplates()
    loadSettings()
  }, [])

  async function loadFindingTemplates(opts = {}) {
    try {
      setFindingsLoading(true)
      const params = { sortBy: opts.sortBy || sortBy }
      if ((opts.category || categoryFilter) !== 'all') params.category = opts.category || categoryFilter
      const [result, categories] = await Promise.all([getTemplates(params), getCategories()])
      setFindingTemplates(result.data)
      findingsNextCursorRef.current = result.nextCursor
      setFindingsHasMore(!!result.nextCursor)
      setCategoryList(categories)
      findingsMountedRef.current = true
    } catch (err) {
      console.error('Failed to load finding templates:', err)
    } finally {
      setFindingsLoading(false)
    }
  }

  // Re-fetch findings when filters or sort change (skip initial mount)
  useEffect(() => {
    if (!findingsMountedRef.current) return
    let cancelled = false
    setFindingsHasMore(false)
    const params = { sortBy }
    if (categoryFilter !== 'all') params.category = categoryFilter
    getTemplates(params)
      .then(result => {
        if (cancelled) return
        setFindingTemplates(result.data)
        findingsNextCursorRef.current = result.nextCursor
        setFindingsHasMore(!!result.nextCursor)
      })
      .catch(err => { if (!cancelled) console.error('Failed to fetch finding templates:', err) })
    return () => { cancelled = true }
  }, [categoryFilter, sortBy])

  const loadMoreFindings = useCallback(async () => {
    if (!findingsNextCursorRef.current || findingsLoadingMore) return
    setFindingsLoadingMore(true)
    try {
      const params = { cursor: findingsNextCursorRef.current, sortBy }
      if (categoryFilter !== 'all') params.category = categoryFilter
      const { data, nextCursor } = await getTemplates(params)
      setFindingTemplates(prev => [...prev, ...data])
      findingsNextCursorRef.current = nextCursor
      setFindingsHasMore(!!nextCursor)
    } catch (err) {
      console.error('Failed to load more finding templates:', err)
    } finally {
      setFindingsLoadingMore(false)
    }
  }, [findingsLoadingMore, categoryFilter, sortBy])

  const findingsSentinelRef = useRef(null)
  useEffect(() => {
    const sentinel = findingsSentinelRef.current
    if (!sentinel || activeTab !== 'findings') return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMoreFindings() },
      { rootMargin: '200px' }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [loadMoreFindings, activeTab, findingsHasMore])

  async function loadReportTemplates() {
    try {
      setReportsLoading(true)
      const data = await getReportTemplates()
      setReportTemplates(data)
    } catch (err) {
      console.error('Failed to load report templates:', err)
    } finally {
      setReportsLoading(false)
    }
  }

  async function loadSettings() {
    try {
      const settings = await getSettings()
      setFindingFields(settings.findingFields || [])
    } catch (err) {
      console.error('Failed to load settings:', err)
    }
  }

  const refreshCategoryList = () => getCategories().then(setCategoryList).catch(() => {})

  const handleEditSave = async (data) => {
    if (!editingTemplate) return
    try {
      const isEdit = !!editingTemplate.id
      if (isEdit) {
        await updateTemplate(editingTemplate.id, data)
      } else {
        await createTemplate(data)
      }
      await loadFindingTemplates()
      refreshCategoryList()
      setEditingTemplate(null)
      toast.success(isEdit ? 'Template saved' : 'Template created')
    } catch (err) {
      console.error('Failed to save template:', err)
      toast.error(err.message || 'Failed to save template')
    }
  }

  // Get a plain-text preview from a template's content fields
  function getContentPreview(finding) {
    if (!finding.content) return ''
    for (const ff of findingFields) {
      const html = finding.content[ff.key]
      if (html) {
        const div = document.createElement('div')
        div.innerHTML = html
        const text = div.textContent || ''
        return text.slice(0, 150)
      }
    }
    return ''
  }

  // Format relative time
  function formatTime(dateStr) {
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now - date
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
    if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`
    return `${Math.floor(diffDays / 365)}y ago`
  }

  const sortOptions = [
    { value: 'updated', label: 'Last Updated' },
    { value: 'title', label: 'Title' },
  ]

  const categoryOptions = useMemo(() => [
    { value: 'all', label: 'All Categories' },
    ...categoryList.map(c => ({ value: c, label: c }))
  ], [categoryList])

  const hasActiveFindingFilter = categoryFilter !== 'all'

  const filteredReports = useMemo(() => {
    return [...reportTemplates]
      .sort((a, b) => {
        switch (sortBy) {
          case 'updated': return new Date(b.updatedAt) - new Date(a.updatedAt)
          case 'title': return a.title.localeCompare(b.title)
          default: return 0
        }
      })
  }, [reportTemplates, sortBy])

  // Icons
  const CategoryIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
    </svg>
  )

  const SortIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
    </svg>
  )

  const PlusIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
    </svg>
  )

  const UploadIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
    </svg>
  )

  // Context menu handler
  const handleContextMenu = (e, item, type) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, item, type })
  }

  // Context menu items - different for findings vs reports
  const getContextMenuItems = (item, type) => {
    if (type === 'finding') {
      const items = []
      if (canEditFindingTemplate(item.createdBy)) {
        items.push({
          label: 'Edit',
          icon: <EditIcon />,
          onClick: () => setEditingTemplate(item),
        })
      }
      if (canCreateFindingTemplate) {
        items.push({
          label: 'Duplicate',
          icon: <DuplicateIcon />,
          onClick: () => handleDuplicate(item),
        })
      }
      if (canEditFindingTemplate(item.createdBy)) {
        if (items.length > 0) items.push({ separator: true })
        items.push({
          label: 'Delete',
          icon: <DeleteIcon />,
          danger: true,
          onClick: () => setDeleteModal({ item, type }),
        })
      }
      return items
    }

    // Report template context menu
    const items = [
      {
        label: 'Download',
        icon: <DownloadIcon />,
        onClick: () => handleDownload(item),
      },
    ]

    if (canManageReportTemplates) {
      items.push(
        { separator: true },
        {
          label: 'Delete',
          icon: <DeleteIcon />,
          danger: true,
          onClick: () => setDeleteModal({ item, type }),
        },
      )
    }

    return items
  }

  const handleDuplicate = async (item) => {
    try {
      await createTemplate({
        title: `${item.title} (Copy)`,
        category: item.category,
        content: item.content,
      })
      await loadFindingTemplates()
      refreshCategoryList()
      toast.success('Template duplicated')
    } catch (err) {
      console.error('Failed to duplicate template:', err)
      toast.error(err.message || 'Failed to duplicate template')
    }
  }

  const handleDownload = async (item) => {
    try {
      await downloadReportTemplate(item.id, item.title)
    } catch (err) {
      console.error('Failed to download template:', err)
      toast.error(err.message || 'Failed to download template')
    }
  }

  const handleDelete = async () => {
    if (!deleteModal) return

    try {
      if (deleteModal.type === 'finding') {
        await deleteTemplate(deleteModal.item.id)
        setFindingTemplates(prev => prev.filter(t => t.id !== deleteModal.item.id))
        refreshCategoryList()
      } else {
        await deleteReportTemplate(deleteModal.item.id)
        setReportTemplates(prev => prev.filter(t => t.id !== deleteModal.item.id))
      }
      toast.success('Template deleted')
    } catch (err) {
      console.error('Failed to delete template:', err)
      toast.error(err.message || 'Failed to delete template')
    }
  }

  const handleUploadReport = async (file, title, description) => {
    try {
      await uploadReportTemplate(file, title, description)
      await loadReportTemplates()
      toast.success('Template uploaded')
    } catch (err) {
      console.error('Failed to upload template:', err)
      toast.error(err.message || 'Failed to upload template')
    }
  }

  const existingCategories = categoryList

  const loading = activeTab === 'findings' ? findingsLoading : reportsLoading
  const currentItems = activeTab === 'findings' ? findingTemplates : filteredReports
  const rawItems = activeTab === 'findings' ? findingTemplates : reportTemplates

  return (
    <Layout>
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text">Templates</h1>
            <p className="text-text-muted mt-1">Manage your reusable finding and report templates</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 mb-6 border-b border-border">
          <button
            onClick={() => {
              handleTabChange('findings')
              setSortBy('updated')
            }}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'findings'
                ? 'border-lavender text-lavender'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            Finding Templates
          </button>
          <button
            onClick={() => {
              handleTabChange('reports')
              setSortBy('updated')
              setCategoryFilter('all')
            }}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === 'reports'
                ? 'border-lavender text-lavender'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            Report Templates
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            {activeTab === 'findings' && (
              <Dropdown
                icon={CategoryIcon}
                label={categoryOptions.find(o => o.value === categoryFilter)?.label}
                options={categoryOptions}
                value={categoryFilter}
                onChange={setCategoryFilter}
                width="w-48"
                isOpen={openDropdown === 'category'}
                onToggle={() => toggleDropdown('category')}
              />
            )}

            <Dropdown
              icon={SortIcon}
              label={sortOptions.find(o => o.value === sortBy)?.label || 'Last Updated'}
              options={sortOptions}
              value={sortBy}
              onChange={setSortBy}
              isOpen={openDropdown === 'sort'}
              onToggle={() => toggleDropdown('sort')}
            />
          </div>

          <div className="flex items-center gap-2">
            {/* View Toggle */}
            <div className="flex items-center h-11 bg-surface border border-border rounded-xl px-1.5">
              <button
                onClick={() => { setViewMode('list'); localStorage.setItem('templatesViewMode', 'list') }}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-hover text-text' : 'text-text-muted hover:text-text'}`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <button
                onClick={() => { setViewMode('grid'); localStorage.setItem('templatesViewMode', 'grid') }}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-hover text-text' : 'text-text-muted hover:text-text'}`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>
            </div>

            {activeTab === 'findings' ? (
              canCreateFindingTemplate && (
                <Button icon={PlusIcon} onClick={() => setEditingTemplate({ title: '', category: '', description: '', content: {} })}>
                  New Finding
                </Button>
              )
            ) : (
              canManageReportTemplates && (
                <Button icon={UploadIcon} onClick={() => setShowUploadModal(true)}>
                  Upload Template
                </Button>
              )
            )}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="text-center py-12">
            <p className="text-text-muted">Loading templates...</p>
          </div>
        ) : currentItems.length === 0 && ((activeTab === 'findings' && hasActiveFindingFilter) || (activeTab === 'reports' && currentItems.length === 0 && rawItems.length > 0)) ? (
          <div className="text-center py-12">
            <svg className="w-12 h-12 mx-auto text-text-muted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <p className="text-text-muted">No {activeTab === 'findings' ? 'findings' : 'templates'} match your filters</p>
            <button
              onClick={() => setCategoryFilter('all')}
              className="mt-3 text-sm text-lavender hover:text-lavender-dark transition-colors"
            >
              Clear filters
            </button>
          </div>
        ) : currentItems.length === 0 ? (
          <div className="text-center py-12">
            <svg className="w-12 h-12 mx-auto text-text-muted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-text-muted">
              {activeTab === 'findings' ? 'No finding templates yet' : 'No report templates yet'}
            </p>
            <p className="text-sm text-text-muted mt-1">
              {activeTab === 'findings'
                ? 'Create your first finding template to get started'
                : isAdmin
                  ? 'Upload a .docx template to get started'
                  : 'An admin needs to upload report templates'
              }
            </p>
          </div>
        ) : (
          <div
            key={`${activeTab}-${viewMode}-${sortBy}-${categoryFilter}`}
            className={`grid ${
              viewMode === 'list' ? 'grid-cols-1 gap-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3'
            }`}
          >
            {activeTab === 'findings' ? (
              // Finding Templates
              findingTemplates.map((finding, index) => (
                <div
                  key={finding.id}
                  className="bg-surface border border-border rounded-2xl p-5 hover:border-lavender/50 transition-all duration-300 cursor-pointer group animate-fade-in"
                  style={{ animationDelay: `${Math.min(index, 5) * (viewMode === 'grid' ? 75 : 50)}ms` }}
                  onClick={() => setEditingTemplate(finding)}
                  onContextMenu={(e) => handleContextMenu(e, finding, 'finding')}
                >
                  {viewMode === 'list' ? (
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-1">
                          <h3 className="font-semibold text-text group-hover:text-lavender transition-colors truncate">
                            {finding.title}
                          </h3>
                          <span className="shrink-0 px-2 py-0.5 bg-hover rounded-md text-xs font-medium text-text-muted">
                            {finding.category}
                          </span>
                        </div>
                        <p className="text-sm text-text-muted truncate">
                          {getContentPreview(finding)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 ml-4">
                        <p className="text-sm text-text-muted whitespace-nowrap">
                          {finding.createdByName ? <>{finding.createdByName}&nbsp; · &nbsp;</> : ''}{formatTime(finding.updatedAt)}
                        </p>
                        <svg className="w-5 h-5 text-text-muted group-hover:text-lavender transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col h-full">
                      <div className="flex items-center justify-between mb-3">
                        <span className="px-2 py-0.5 bg-hover rounded-md text-xs font-medium text-text-muted">
                          {finding.category}
                        </span>
                      </div>
                      <h3 className="font-semibold text-text group-hover:text-lavender transition-colors mb-2 line-clamp-2">
                        {finding.title}
                      </h3>
                      <p className="text-sm text-text-muted mb-4 line-clamp-2">{getContentPreview(finding)}</p>
                      <p className="text-xs text-text-muted mt-auto">{finding.createdByName ? <>{finding.createdByName}&nbsp; · &nbsp;</> : ''}Updated {formatTime(finding.updatedAt)}</p>
                    </div>
                  )}
                </div>
              ))
            ) : (
              // Report Templates
              filteredReports.map((template, index) => (
                viewMode === 'list' ? (
                  <div
                    key={template.id}
                    className="bg-surface border border-border rounded-2xl p-5 transition-all duration-300 group animate-fade-in hover:border-lavender/50 cursor-pointer"
                    style={{ animationDelay: `${Math.min(index, 5) * 50}ms` }}
                    onClick={() => handleDownload(template)}
                    onContextMenu={(e) => handleContextMenu(e, template, 'report')}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4 flex-1 min-w-0">
                        <div className="w-10 h-12 bg-bg border border-border rounded-lg flex items-center justify-center shrink-0">
                          <DocxIcon />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-3 mb-1">
                            <h3 className="font-semibold text-text group-hover:text-lavender transition-colors truncate">
                              {template.title}
                            </h3>
                            <span className="shrink-0 px-2 py-0.5 bg-lavender/10 text-lavender rounded-md text-xs font-medium">
                              .docx
                            </span>
                          </div>
                          <p className="text-sm text-text-muted truncate">
                            {template.description || `Uploaded by ${template.createdBy}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 ml-4">
                        <p className="text-sm text-text-muted whitespace-nowrap">
                          {formatTime(template.updatedAt)}
                        </p>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDownload(template)
                          }}
                          className="p-1 text-text-muted hover:text-lavender transition-colors"
                          title="Download"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    key={template.id}
                    className="bg-surface border border-border rounded-2xl overflow-hidden transition-all duration-300 group animate-fade-in hover:border-lavender/50 cursor-pointer"
                    style={{ animationDelay: `${Math.min(index, 5) * 75}ms` }}
                    onClick={() => handleDownload(template)}
                    onContextMenu={(e) => handleContextMenu(e, template, 'report')}
                  >
                    {/* Document Preview — a clean file glyph, not a skeleton */}
                    <div className="relative aspect-[3/2] bg-hover/40 flex items-center justify-center">
                      <svg className="w-12 h-12 text-lavender/60 group-hover:text-lavender transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      {/* Hover overlay with download */}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-all duration-300 flex items-center justify-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDownload(template)
                          }}
                          className="w-9 h-9 bg-lavender text-white rounded-full shadow-md flex items-center justify-center opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all duration-300"
                          title="Download"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                        </button>
                      </div>
                      {/* Badge */}
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-lavender/90 text-white rounded text-[10px] font-medium">
                        .docx
                      </span>
                    </div>
                    {/* Info */}
                    <div className="px-3 py-2.5 border-t border-border">
                      <h3 className="text-sm font-semibold text-text group-hover:text-lavender transition-colors truncate">
                        {template.title}
                      </h3>
                      <p className="text-xs text-text-muted mt-1">Updated {formatTime(template.updatedAt)}</p>
                    </div>
                  </div>
                )
              ))
            )}
          </div>
        )}

        {/* Infinite scroll: persistent loading footer (sentinel) for finding templates */}
        {activeTab === 'findings' && findingsHasMore && (
          <LoadMoreSpinner ref={findingsSentinelRef} />
        )}

        {/* Context Menu */}
        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            items={getContextMenuItems(contextMenu.item, contextMenu.type)}
            onClose={() => setContextMenu(null)}
          />
        )}

        {/* Delete Confirmation Modal */}
        <ConfirmModal
          isOpen={!!deleteModal}
          onClose={() => setDeleteModal(null)}
          onConfirm={handleDelete}
          title={deleteModal?.type === 'finding' ? 'Delete Finding Template' : 'Delete Report Template'}
          message={deleteModal ? `Are you sure you want to delete "${deleteModal.item.title}"? This action cannot be undone.` : ''}
          confirmLabel="Delete"
          danger
        />

        {/* Finding Template Modal (create & edit) */}
        <EditFindingTemplateModal
          isOpen={!!editingTemplate}
          onClose={() => setEditingTemplate(null)}
          onSave={handleEditSave}
          template={editingTemplate}
          existingCategories={existingCategories}
          findingFields={findingFields}
          readOnly={editingTemplate?.id ? !canEditFindingTemplate(editingTemplate.createdBy) : false}
        />

        {/* Upload Report Template Modal */}
        <UploadReportTemplateModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          onUpload={handleUploadReport}
        />
    </Layout>
  )
}

// Context menu icons
const EditIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
  </svg>
)

const DuplicateIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
  </svg>
)

const DeleteIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
  </svg>
)

const DocxIcon = () => (
  <svg className="w-5 h-6" viewBox="0 0 20 24" fill="none">
    <path d="M12 0H3a2 2 0 00-2 2v20a2 2 0 002 2h14a2 2 0 002-2V7l-7-7z" fill="currentColor" className="text-lavender/20" />
    <path d="M12 0v5a2 2 0 002 2h5L12 0z" fill="currentColor" className="text-lavender/40" />
    <text x="10" y="17" textAnchor="middle" fontSize="6" fontWeight="bold" fill="currentColor" className="text-lavender">W</text>
  </svg>
)

const DownloadIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
  </svg>
)

export default Templates
