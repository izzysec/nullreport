import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import Dropdown from '../components/ui/Dropdown'
import Button from '../components/ui/Button'
import ContextMenu from '../components/ui/ContextMenu'
import ConfirmModal from '../components/ui/ConfirmModal'
import NewReportModal from '../components/NewReportModal'
import LoadMoreSpinner from '../components/ui/LoadMoreSpinner'
import * as reportsService from '../services/reports'
import { getClients } from '../services/reports'
import { getSettings } from '../services/settings'
import { getReportTemplates } from '../services/reportTemplates'
import { useToast } from '../components/ui/Toast'
import { usePermissions } from '../hooks/usePermissions'

function Reports() {
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('reportsViewMode') || 'list')
  const [sortBy, setSortBy] = useState('updated')
  const [statusFilter, setStatusFilter] = useState('all')
  const [clientFilter, setClientFilter] = useState('all')
  const [openDropdown, setOpenDropdown] = useState(null)

  const [contextMenu, setContextMenu] = useState(null)
  const [deleteModal, setDeleteModal] = useState(null)
  const [newReportModalOpen, setNewReportModalOpen] = useState(false)

  const [reports, setReports] = useState([])
  const [clientList, setClientList] = useState([])
  const [reportStatuses, setReportStatuses] = useState([])
  const [reportTemplates, setReportTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const nextCursorRef = useRef(null)
  const mountedRef = useRef(false)

  const navigate = useNavigate()
  const toast = useToast()
  const { canCreateReport, canEditReport, canDeleteReport } = usePermissions()

  // Fetch reports, clients, and settings on mount
  useEffect(() => {
    Promise.all([
      reportsService.getReports(),
      getClients(),
      getSettings(),
      getReportTemplates()
    ])
      .then(([result, clients, settings, templates]) => {
        setReports(result.data)
        nextCursorRef.current = result.nextCursor
        setHasMore(!!result.nextCursor)
        setClientList(clients)
        setReportStatuses(settings.reportStatuses || [])
        setReportTemplates(templates)
        mountedRef.current = true
      })
      .catch(err => console.error('Failed to fetch reports:', err))
      .finally(() => setLoading(false))
  }, [])

  // Re-fetch when filters or sort change (skip initial mount)
  useEffect(() => {
    if (!mountedRef.current) return
    let cancelled = false
    setHasMore(false)
    const params = { sortBy }
    if (statusFilter !== 'all') params.status = statusFilter
    if (clientFilter !== 'all') params.client = clientFilter
    reportsService.getReports(params)
      .then(result => {
        if (cancelled) return
        setReports(result.data)
        nextCursorRef.current = result.nextCursor
        setHasMore(!!result.nextCursor)
      })
      .catch(err => { if (!cancelled) console.error('Failed to fetch reports:', err) })
    return () => { cancelled = true }
  }, [statusFilter, clientFilter, sortBy])

  // Load more reports for infinite scroll
  const loadMore = useCallback(async () => {
    if (!nextCursorRef.current || loadingMore) return
    setLoadingMore(true)
    try {
      const params = { cursor: nextCursorRef.current, sortBy }
      if (statusFilter !== 'all') params.status = statusFilter
      if (clientFilter !== 'all') params.client = clientFilter
      const { data, nextCursor } = await reportsService.getReports(params)
      setReports(prev => [...prev, ...data])
      nextCursorRef.current = nextCursor
      setHasMore(!!nextCursor)
    } catch (err) {
      console.error('Failed to load more reports:', err)
    } finally {
      setLoadingMore(false)
    }
  }, [loadingMore, statusFilter, clientFilter, sortBy])

  // Intersection observer for infinite scroll sentinel
  const sentinelRef = useRef(null)
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore() },
      { rootMargin: '200px' }
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [loadMore, hasMore])

  const toggleDropdown = (name) => {
    setOpenDropdown(openDropdown === name ? null : name)
  }

  const sortOptions = [
    { value: 'updated', label: 'Last Updated' },
    { value: 'title', label: 'Title' },
  ]

  const statusOptions = useMemo(() => [
    { value: 'all', label: 'All Status' },
    ...reportStatuses.map(s => ({ value: s.key, label: s.label }))
  ], [reportStatuses])

  const clientOptions = useMemo(() => [
    { value: 'all', label: 'All Clients' },
    ...clientList.map(c => ({ value: c, label: c }))
  ], [clientList])

  // Format relative time
  const formatTime = (dateStr) => {
    const date = new Date(dateStr)
    const now = new Date()
    const diff = now - date
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)

    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes}m ago`
    if (hours < 24) return `${hours}h ago`
    if (days < 7) return `${days}d ago`
    if (days < 30) return `${Math.floor(days / 7)}w ago`
    return `${Math.floor(days / 30)}mo ago`
  }

  const hasActiveFilter = statusFilter !== 'all' || clientFilter !== 'all'

  const statusMap = useMemo(() => {
    const map = {}
    for (const s of reportStatuses) {
      map[s.key] = { label: s.label, color: s.color }
    }
    return map
  }, [reportStatuses])

  const totalFindings = (findings) =>
    findings.critical + findings.high + findings.medium + findings.low + findings.info

  // Icons
  const StatusIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  )

  const ClientIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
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

  const handleContextMenu = (e, report) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, report })
  }

  const getContextMenuItems = (report) => {
    const items = [
      {
        label: canEditReport(report.assignees) ? 'Edit' : 'View',
        icon: <EditIcon />,
        onClick: () => navigate(`/reports/${report.id}`),
      },
    ]
    if (canDeleteReport(report.createdBy)) {
      items.push(
        { separator: true },
        {
          label: 'Delete',
          icon: <DeleteIcon />,
          danger: true,
          onClick: () => setDeleteModal(report),
        }
      )
    }
    return items
  }

  const handleDelete = async () => {
    if (!deleteModal) return
    try {
      await reportsService.deleteReport(deleteModal.id)
      setReports(prev => prev.filter(r => r.id !== deleteModal.id))
      toast.success('Report deleted')
    } catch (err) {
      console.error('Failed to delete report:', err)
      toast.error(err.message || 'Failed to delete report')
    }
    setDeleteModal(null)
  }

  const handleCreateReport = async (data) => {
    try {
      const report = await reportsService.createReport(data.title, data.client, data.templateId)
      setReports(prev => [report, ...prev])
      // Refresh client list if this is a new client name
      if (!clientList.includes(data.client)) {
        getClients().then(setClientList).catch(() => {})
      }
      navigate(`/reports/${report.id}`)
    } catch (err) {
      console.error('Failed to create report:', err)
      toast.error(err.message || 'Failed to create report')
    }
  }

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center py-24">
          <div className="w-8 h-8 border-2 border-lavender border-t-transparent rounded-full animate-spin" />
        </div>
      </Layout>
    )
  }

  return (
    <Layout>
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold text-text">Reports</h1>
            <p className="text-text-muted mt-1">Manage your security reports</p>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Dropdown
              icon={StatusIcon}
              label={statusOptions.find(o => o.value === statusFilter)?.label}
              options={statusOptions}
              value={statusFilter}
              onChange={setStatusFilter}
              isOpen={openDropdown === 'status'}
              onToggle={() => toggleDropdown('status')}
            />

            <Dropdown
              icon={ClientIcon}
              label={clientOptions.find(o => o.value === clientFilter)?.label}
              options={clientOptions}
              value={clientFilter}
              onChange={setClientFilter}
              width="w-48"
              isOpen={openDropdown === 'client'}
              onToggle={() => toggleDropdown('client')}
            />

            <Dropdown
              icon={SortIcon}
              label={sortOptions.find(o => o.value === sortBy)?.label}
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
                onClick={() => { setViewMode('list'); localStorage.setItem('reportsViewMode', 'list') }}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'list' ? 'bg-hover text-text' : 'text-text-muted hover:text-text'}`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <button
                onClick={() => { setViewMode('grid'); localStorage.setItem('reportsViewMode', 'grid') }}
                className={`p-2 rounded-lg transition-colors ${viewMode === 'grid' ? 'bg-hover text-text' : 'text-text-muted hover:text-text'}`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>
            </div>

            {canCreateReport && (
              <Button icon={PlusIcon} onClick={() => setNewReportModalOpen(true)}>
                New Report
              </Button>
            )}
          </div>
        </div>

        {/* Reports Container */}
        {reports.length === 0 && hasActiveFilter ? (
          <div className="text-center py-12">
            <svg className="w-12 h-12 mx-auto text-text-muted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-text-muted">No reports match your filters</p>
            <button
              onClick={() => {
                setStatusFilter('all')
                setClientFilter('all')
              }}
              className="mt-3 text-sm text-lavender hover:text-lavender-dark transition-colors"
            >
              Clear filters
            </button>
          </div>
        ) : reports.length === 0 ? (
          <div className="text-center py-24">
            <svg className="w-16 h-16 mx-auto text-text-muted mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-text-muted text-lg mb-2">No reports yet</p>
            <p className="text-text-muted text-sm">Create your first security report to get started</p>
          </div>
        ) : (
        <div
          key={`${viewMode}-${sortBy}-${statusFilter}-${clientFilter}`}
          className={`grid ${
            viewMode === 'list' ? 'grid-cols-1 gap-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3'
          }`}
        >
          {reports.map((report, index) => (
            <div
              key={report.id}
              className="bg-surface border border-border rounded-2xl p-5 hover:border-lavender/50 transition-all duration-300 cursor-pointer group animate-fade-in"
              style={{ animationDelay: `${Math.min(index, 5) * (viewMode === 'grid' ? 75 : 50)}ms` }}
              onClick={() => navigate(`/reports/${report.id}`)}
              onContextMenu={(e) => handleContextMenu(e, report)}
            >
              {viewMode === 'list' ? (
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="font-semibold text-text group-hover:text-lavender transition-colors">
                        {report.title}
                      </h3>
                      <span
                        className="px-2 py-0.5 rounded-md text-xs font-medium"
                        style={{
                          backgroundColor: statusMap[report.status]?.color ? `${statusMap[report.status].color}1A` : '#6B72801A',
                          color: statusMap[report.status]?.color || '#6B7280',
                        }}
                      >
                        {statusMap[report.status]?.label || report.status}
                      </span>
                    </div>
                    <p className="text-sm text-text-muted">
                      {report.client}{report.createdByName ? <>&nbsp; · &nbsp;{report.createdByName}</> : ''}&nbsp; · &nbsp;Updated {formatTime(report.updatedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <p className="text-sm text-text-muted">
                      {totalFindings(report.findings)} findings
                    </p>
                    <svg className="w-5 h-5 text-text-muted group-hover:text-lavender transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col h-full">
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className="px-2 py-0.5 rounded-md text-xs font-medium"
                      style={{
                        backgroundColor: statusMap[report.status]?.color ? `${statusMap[report.status].color}1A` : '#6B72801A',
                        color: statusMap[report.status]?.color || '#6B7280',
                      }}
                    >
                      {statusMap[report.status]?.label || report.status}
                    </span>
                    <span className="text-sm text-text-muted">{totalFindings(report.findings)} findings</span>
                  </div>
                  <h3 className="font-semibold text-text group-hover:text-lavender transition-colors mb-2">
                    {report.title}
                  </h3>
                  <p className="text-sm text-text-muted mb-4">{report.client}</p>
                  <p className="text-xs text-text-muted mt-auto">{report.createdByName ? <>{report.createdByName}&nbsp; · &nbsp;</> : ''}Updated {formatTime(report.updatedAt)}</p>
                </div>
              )}
            </div>
          ))}
        </div>
        )}

        {/* Infinite scroll: persistent loading footer (sentinel) */}
        {hasMore && <LoadMoreSpinner ref={sentinelRef} />}

        {/* Context Menu */}
        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            items={getContextMenuItems(contextMenu.report)}
            onClose={() => setContextMenu(null)}
          />
        )}

        {/* Delete Confirmation Modal */}
        <ConfirmModal
          isOpen={!!deleteModal}
          onClose={() => setDeleteModal(null)}
          onConfirm={handleDelete}
          title="Delete Report"
          message={deleteModal ? `Are you sure you want to delete "${deleteModal.title}"? This action cannot be undone.` : ''}
          confirmLabel="Delete"
          danger
        />

        {/* New Report Modal */}
        <NewReportModal
          isOpen={newReportModalOpen}
          onClose={() => setNewReportModalOpen(false)}
          onCreate={handleCreateReport}
          existingClients={clientList}
          reportTemplates={reportTemplates}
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

const DeleteIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
  </svg>
)

export default Reports
