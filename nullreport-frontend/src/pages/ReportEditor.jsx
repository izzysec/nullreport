import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Layout from '../components/Layout'
import ConfirmModal from '../components/ui/ConfirmModal'
import DropdownMenu from '../components/ui/DropdownMenu'
import Backdrop from '../components/ui/Backdrop'
import CVSSCalculatorModal from '../components/CVSSCalculatorModal'
import FindingTemplateModal from '../components/FindingTemplateModal'
import DuplicateFindingModal from '../components/DuplicateFindingModal'
import RichTextEditor from '../components/RichTextEditor'
import SaveIndicator from '../components/ui/SaveIndicator'
import ExportReadinessPanel from '../components/ExportReadinessPanel'
import { getReport, updateReport, updateReportAssignees, getClients, exportReportDocx } from '../services/reports'
import { getSettings } from '../services/settings'
import { getReportTemplates } from '../services/reportTemplates'
import { getAssignableUsers } from '../services/users'
import * as sectionsApi from '../services/sections'
import * as findingsApi from '../services/findings'
import * as commentsApi from '../services/comments'
import * as activityApi from '../services/activity'
import { useToast } from '../components/ui/Toast'
import { usePermissions } from '../hooks/usePermissions'
import { useAuth } from '../context/AuthContext'
import { useReportTitle } from '../context/ReportTitleContext'
import { useAutoSave } from '../hooks/useAutoSave'
import Tooltip from '../components/ui/Tooltip'
import CommentPanel from '../components/CommentPanel'
import ActivityTab from '../components/ActivityTab'
import PresenceIndicator from '../components/PresenceIndicator'
import { usePresence } from '../hooks/usePresence'
import * as aiApi from '../services/ai'

// Helper to copy text to clipboard and show toast
const copyToClipboard = async (text, toast) => {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Copied!')
  } catch {
    toast.error('Failed to copy')
  }
}

// Helper to convert field names to snake_case for templates
const toSnakeCase = (str) => {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

// Backend comment shape -> the flat shape CommentPanel renders: `author` is a
// NAME STRING (it calls author.charAt) plus a separate authorId, and the time
// field is `timestamp`, not `createdAt`. Shared by the initial load, the
// optimistic add, and the live WS upsert so the three paths can't drift.
function normalizeComment(c) {
  return {
    id: c.id,
    author: c.author?.name || 'Unknown',
    authorId: c.authorId,
    text: c.text,
    timestamp: c.createdAt,
    resolved: c.resolved,
  }
}

// Helper to group flat comments array into { 'section-{id}': [...], 'finding-{id}': [...] }
function groupComments(commentsArray) {
  const grouped = {}
  for (const c of commentsArray) {
    const key = `${c.targetType}-${c.targetId}`
    if (!grouped[key]) grouped[key] = []
    grouped[key].push(normalizeComment(c))
  }
  return grouped
}


function CommentBadge({ count, isOpen, onClick }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick() }}
      className={`relative flex-shrink-0 p-1.5 rounded-lg transition-colors ${
        isOpen
          ? 'text-lavender bg-lavender/10'
          : 'text-text-muted hover:text-lavender hover:bg-lavender/5'
      }`}
      title={count > 0 ? `${count} open comment${count !== 1 ? 's' : ''}` : 'Add comment'}
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
      </svg>
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] flex items-center justify-center text-[9px] font-bold bg-lavender text-white rounded-full px-0.5">
          {count}
        </span>
      )}
    </button>
  )
}
// --- End Comments Prototype ---

function ReportEditor() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { setReportTitle } = useReportTitle()

  const [title, setTitle] = useState('')
  const [client, setClient] = useState('')
  const [status, setStatus] = useState('draft')
  const [templateId, setTemplateId] = useState(null)
  const [reportTemplates, setReportTemplates] = useState([])
  const [reportStatuses, setReportStatuses] = useState([])
  const [severityColorSettings, setSeverityColorSettings] = useState([])
  const [aiEnabled, setAiEnabled] = useState(true) // false when AI provider is 'off'
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false)
  const [isEditingClient, setIsEditingClient] = useState(false)
  const [activeTab, setActiveTab] = useState('metadata')
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false)
  // Focus payload set by the export readiness panel when a user clicks
  // "jump to fix" on a warning row. Sidebar components consume it.
  const [pendingFocus, setPendingFocus] = useState(null)

  const clientDropdownRef = useRef(null)
  const exportDropdownRef = useRef(null)
  const [fields, setFields] = useState([])
  const [findingFields, setFindingFields] = useState([])
  const [sections, setSections] = useState([])
  const [findings, setFindings] = useState([])

  // Comments (fetched from API, grouped by targetType-targetId)
  const [comments, setComments] = useState({})
  const [focusedCommentKey, setFocusedCommentKey] = useState(null) // { key, ts } to force re-trigger even on same key

  // Activity feed
  const [activityEvents, setActivityEvents] = useState([])
  const [activityCursor, setActivityCursor] = useState(null)
  const [activityHasMore, setActivityHasMore] = useState(false)
  const [activityLoading, setActivityLoading] = useState(false)

  const handleActivityEvent = useCallback((event) => {
    // Upsert by id: a coalesced event arrives with the same id and a bumped
    // timestamp, so replace any existing copy and re-sort newest-first.
    setActivityEvents(prev => {
      const without = prev.filter(e => e.id !== event.id)
      return [event, ...without].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    })
  }, [])

  // Live comment sync from other users. Idempotent (upsert / remove by id) so a
  // broadcast echoing this client's own change is a harmless no-op.
  const handleCommentEvent = useCallback((msg) => {
    setComments(prev => {
      if (msg.op === 'deleted') {
        const key = `${msg.targetType}-${msg.targetId}`
        if (!prev[key]) return prev
        return { ...prev, [key]: prev[key].filter(c => c.id !== msg.commentId) }
      }
      const c = msg.comment
      if (!c) return prev
      const key = `${c.targetType}-${c.targetId}`
      const incoming = normalizeComment(c)
      const without = (prev[key] || []).filter(x => x.id !== incoming.id)
      return { ...prev, [key]: [...without, incoming].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)) }
    })
  }, [])

  const { user: currentUser } = useAuth()
  const { users: presenceUsers, acquireLock, releaseLock, isLockedByOther } = usePresence(id, currentUser?.id, { onActivity: handleActivityEvent, onComment: handleCommentEvent })

  // Assignees
  const [assignees, setAssignees] = useState([])
  const [assignableUsers, setAssignableUsers] = useState([])
  const [createdBy, setCreatedBy] = useState(null)

  // Loading and saving state
  const [loading, setLoading] = useState(true)
  const [existingClients, setExistingClients] = useState([])
  const toast = useToast()
  const { canEditReport, canManageAssignees } = usePermissions()
  const isReadOnly = !canEditReport(assignees)

  // Auto-save report-level fields (title, client, templateId, metadata fields)
  const reportAutoSave = useAutoSave(
    useCallback((data) => updateReport(id, data), [id]),
  )
  const [contentSaveInfo, setContentSaveInfo] = useState({ status: 'idle', lastSavedAt: null })
  const [findingSaveInfo, setFindingSaveInfo] = useState({ status: 'idle', lastSavedAt: null })
  const contentFlushRef = useRef(null)
  const findingsFlushRef = useRef(null)

  // Pick the most "active" status (saving > error > saved > idle) so the
  // header always reflects whichever channel is currently doing work.
  const STATUS_RANK = { saving: 3, error: 2, saved: 1, idle: 0 }
  const allStatuses = [reportAutoSave.status, contentSaveInfo.status, findingSaveInfo.status]
  const combinedSaveStatus = allStatuses.reduce(
    (acc, s) => (STATUS_RANK[s] > STATUS_RANK[acc] ? s : acc),
    'idle',
  )
  const combinedLastSavedAt = Math.max(
    reportAutoSave.lastSavedAt || 0,
    contentSaveInfo.lastSavedAt || 0,
    findingSaveInfo.lastSavedAt || 0,
  ) || null

  const switchTab = useCallback((tab) => {
    reportAutoSave.flush()
    contentFlushRef.current?.()
    findingsFlushRef.current?.()
    setActiveTab(tab)
  }, [reportAutoSave])

  // Flush all pending auto-saves on unmount (navigation away)
  useEffect(() => {
    return () => {
      reportAutoSave.flush()
      contentFlushRef.current?.()
      findingsFlushRef.current?.()
    }
  }, [])

  // Sync report title to navbar context
  useEffect(() => {
    setReportTitle(title || 'Untitled Report')
    return () => setReportTitle(null)
  }, [title, setReportTitle])

  // Load report data on mount
  useEffect(() => {
    async function loadReport() {
      try {
        setLoading(true)
        const [report, clients, settings, templates, assignableList] = await Promise.all([
          getReport(id),
          getClients(),
          getSettings(),
          getReportTemplates(),
          getAssignableUsers(),
        ])

        setTitle(report.title)
        setClient(report.client)
        setStatus(report.status || 'draft')
        setTemplateId(report.templateId || null)
        setReportTemplates(templates)
        setReportStatuses(settings.reportStatuses || [])
        setSeverityColorSettings(settings.severityColors || [])
        setAiEnabled(settings.aiConfig?.provider !== 'off')
        setFields(report.fields || [])
        setFindingFields(report.findingFields || [
          { key: 'description', label: 'Description', order: 0 },
          { key: 'details', label: 'Details', order: 1 },
          { key: 'impact', label: 'Impact', order: 2 },
          { key: 'remediation', label: 'Remediation', order: 3 },
        ])
        setSections(report.sections || [])
        setFindings(report.findings || [])
        setAssignees(report.assignees || [])
        setCreatedBy(report.createdBy)
        setAssignableUsers(assignableList || [])

        setExistingClients(clients)
      } catch (err) {
        console.error('Failed to load report:', err)
        if (err.status === 404) {
          navigate('/reports')
        } else {
          toast.error(err.message || 'Failed to load report')
        }
      } finally {
        setLoading(false)
      }
    }

    loadReport()
  }, [id])

  // Comments and activity load in their own effect, separate from the report
  // itself, so a failure here never blocks the editor.
  useEffect(() => {
    let cancelled = false
    Promise.all([commentsApi.getComments(id), activityApi.getActivity(id)])
      .then(([commentsRaw, activityResult]) => {
        if (cancelled) return
        setComments(groupComments(commentsRaw))
        setActivityEvents(activityResult.data || [])
        setActivityCursor(activityResult.nextCursor)
        setActivityHasMore(!!activityResult.nextCursor)
      })
      .catch(err => console.error('Failed to load comments/activity:', err))
    return () => { cancelled = true }
  }, [id])

  // Comment handlers (shared between content + findings tabs)
  const addComment = async (itemKey, text) => {
    // itemKey is "section-{id}" or "finding-{id}"
    const [targetType, targetId] = [itemKey.split('-')[0], itemKey.slice(itemKey.indexOf('-') + 1)]

    // Optimistic update
    const tempComment = {
      id: `temp-${Date.now()}`,
      author: currentUser?.name || 'You',
      authorId: currentUser?.id,
      text,
      timestamp: new Date().toISOString(),
      resolved: false,
    }
    setComments(prev => ({
      ...prev,
      [itemKey]: [...(prev[itemKey] || []), tempComment]
    }))

    try {
      const created = await commentsApi.createComment(id, { targetType, targetId, text })
      // Replace temp comment with the real one, deduping by id in case the live
      // WS broadcast of our own comment already inserted it.
      setComments(prev => {
        const seen = new Set()
        const list = (prev[itemKey] || [])
          .map(c => (c.id === tempComment.id ? normalizeComment(created) : c))
          .filter(c => (seen.has(c.id) ? false : (seen.add(c.id), true)))
        return { ...prev, [itemKey]: list }
      })
    } catch (err) {
      // Rollback
      setComments(prev => ({
        ...prev,
        [itemKey]: (prev[itemKey] || []).filter(c => c.id !== tempComment.id)
      }))
      toast.error(err.message || 'Failed to add comment')
    }
  }

  const toggleResolve = async (itemKey, commentId) => {
    const thread = comments[itemKey] || []
    const comment = thread.find(c => c.id === commentId)
    if (!comment) return

    const newResolved = !comment.resolved

    // Optimistic update
    setComments(prev => ({
      ...prev,
      [itemKey]: (prev[itemKey] || []).map(c => c.id === commentId ? { ...c, resolved: newResolved } : c)
    }))

    try {
      await commentsApi.updateComment(id, commentId, { resolved: newResolved })
    } catch (err) {
      // Rollback
      setComments(prev => ({
        ...prev,
        [itemKey]: (prev[itemKey] || []).map(c => c.id === commentId ? { ...c, resolved: !newResolved } : c)
      }))
      toast.error(err.message || 'Failed to update comment')
    }
  }

  const deleteComment = async (itemKey, commentId) => {
    const thread = comments[itemKey] || []
    const comment = thread.find(c => c.id === commentId)
    if (!comment) return

    // Optimistic removal
    setComments(prev => ({
      ...prev,
      [itemKey]: (prev[itemKey] || []).filter(c => c.id !== commentId)
    }))

    try {
      await commentsApi.deleteComment(id, commentId)
    } catch (err) {
      // Rollback
      setComments(prev => ({
        ...prev,
        [itemKey]: [...(prev[itemKey] || []), comment].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      }))
      toast.error(err.message || 'Failed to delete comment')
    }
  }

  // Load more activity events (pagination)
  const loadMoreActivity = async () => {
    if (activityLoading || !activityCursor) return
    setActivityLoading(true)
    try {
      const result = await activityApi.getActivity(id, { cursor: activityCursor })
      setActivityEvents(prev => [...prev, ...(result.data || [])])
      setActivityCursor(result.nextCursor)
      setActivityHasMore(!!result.nextCursor)
    } catch (err) {
      toast.error(err.message || 'Failed to load activity')
    } finally {
      setActivityLoading(false)
    }
  }

  // Cycle through threads with open comments (oldest → newest)
  // Only includes threads whose target section/finding actually exists
  const cycleComment = () => {
    const sectionIds = new Set(sections.map(s => s.id))
    const findingIds = new Set(findings.map(f => f.id))

    const threads = Object.entries(comments)
      .filter(([key, list]) => {
        if (!list.some(c => !c.resolved)) return false
        // Only include if the target still exists
        if (key.startsWith('section-')) return sectionIds.has(key.slice('section-'.length))
        if (key.startsWith('finding-')) return findingIds.has(key.slice('finding-'.length))
        return false
      })
      .map(([key, list]) => {
        const oldest = list.filter(c => !c.resolved).reduce((a, b) => a.timestamp < b.timestamp ? a : b)
        return { key, timestamp: oldest.timestamp }
      })
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))

    if (threads.length === 0) return

    // Find current position and advance
    const currentKey = focusedCommentKey?.key
    const currentIdx = threads.findIndex(t => t.key === currentKey)
    const nextIdx = (currentIdx + 1) % threads.length
    const nextKey = threads[nextIdx].key

    // Switch to the right tab
    const targetTab = nextKey.startsWith('section-') ? 'content' : 'findings'
    switchTab(targetTab)
    setFocusedCommentKey({ key: nextKey, ts: Date.now() })
  }

  const handleStatusChange = async (newStatus) => {
    setStatus(newStatus)
    // (The status dropdown closes itself in the child component; calling
    // setStatusDropdownOpen here referenced an undefined setter and threw before
    // the save below ever ran, so status changes never persisted.)
    try {
      await updateReport(id, { status: newStatus })
    } catch (err) {
      console.error('Failed to update status:', err)
      toast.error(err.message || 'Failed to update status')
    }
  }

  // Save all changes

  // Generate template syntax based on current report data
  const generateTemplateSyntax = () => {
    let syntax = ''

    // Report basics
    syntax += '=== Report ===\n'
    syntax += '{{title}}\n'
    syntax += '{{client}}\n'
    syntax += '\n'

    // Metadata fields
    if (fields.length > 0) {
      syntax += '=== Metadata ===\n'
      fields.forEach(field => {
        if (field.name) {
          syntax += `{{${toSnakeCase(field.name)}}}\n`
        }
      })
      syntax += '\n'
    }

    // Content sections
    if (sections.length > 0) {
      syntax += '=== Content Sections ===\n'
      sections.forEach(section => {
        syntax += `{{sections.${toSnakeCase(section.title)}}}\n`
      })
      syntax += '\n'
    }

    // Findings
    syntax += '=== Findings ===\n'
    syntax += '{{#findings}}\n'
    syntax += '  {{title}}\n'
    syntax += '  {{severity}}\n'
    syntax += '  {{cvss_score}}\n'
    syntax += '  {{cvss_vector}}\n'

    // Get unique fields from all findings
    const allFieldKeys = new Set(findingFields.map(f => f.key))
    findings.forEach(finding => {
      const hiddenFields = finding.hiddenFields || []
      hiddenFields.forEach(key => allFieldKeys.delete(key))

      if (finding.customFields) {
        finding.customFields.forEach(cf => {
          allFieldKeys.add(`custom:${cf.name}`)
        })
      }
    })

    allFieldKeys.forEach(key => {
      if (key.startsWith('custom:')) {
        syntax += `  {{${toSnakeCase(key.replace('custom:', ''))}}}\n`
      } else {
        syntax += `  {{${key}}}\n`
      }
    })

    syntax += '  {{_num}}  (auto-numbering: 1, 2, 3...)\n'
    syntax += '  {{_index}}  (zero-based: 0, 1, 2...)\n'
    syntax += '{{/findings}}\n'

    return syntax
  }

  // Returns a structured readiness checklist for the Export panel. Each
  // item has a 'status' ('ok' | 'warn') and — when status is 'warn' —
  // a 'focus' payload the panel uses to jump-to-fix.
  const getExportReadiness = () => {
    const items = []

    // -- Metadata
    const emptyMeta = fields.filter(f => f.name && !f.value)
    if (emptyMeta.length === 0) {
      items.push({
        id: 'metadata', status: 'ok',
        label: 'Metadata complete',
        subtitle: `${fields.filter(f => f.name).length} field${fields.filter(f => f.name).length !== 1 ? 's' : ''} filled`,
      })
    } else {
      items.push({
        id: 'metadata', status: 'warn', count: emptyMeta.length,
        label: `${emptyMeta.length} empty metadata field${emptyMeta.length > 1 ? 's' : ''}`,
        subtitle: emptyMeta.map(f => f.name).slice(0, 3).join(' · '),
        focus: { tab: 'metadata' },
      })
    }

    // -- Sections
    const emptySections = sections.filter(s => !s.content || s.content === '<p></p>')
    if (sections.length === 0) {
      items.push({
        id: 'sections', status: 'warn', count: 1,
        label: 'No sections yet',
        subtitle: 'A report needs at least one section',
        focus: { tab: 'content' },
      })
    } else if (emptySections.length === 0) {
      items.push({
        id: 'sections', status: 'ok',
        label: 'All sections have content',
        subtitle: `${sections.length} section${sections.length !== 1 ? 's' : ''} ready`,
      })
    } else {
      items.push({
        id: 'sections', status: 'warn', count: emptySections.length,
        label: `${emptySections.length} empty section${emptySections.length > 1 ? 's' : ''}`,
        subtitle: emptySections.map(s => s.title).slice(0, 3).join(' · '),
        focus: { tab: 'content', sectionId: emptySections[0].id },
      })
    }

    // -- Findings (titles + per-finding field completeness)
    const untitled = findings.filter(f => !f.title)
    if (untitled.length > 0) {
      const firstIdx = findings.findIndex(f => !f.title)
      items.push({
        id: 'untitled-findings', status: 'warn', count: untitled.length,
        label: `${untitled.length} untitled finding${untitled.length > 1 ? 's' : ''}`,
        subtitle: firstIdx >= 0 ? `Finding #${firstIdx + 1} has no title` : '',
        focus: { tab: 'findings', findingId: untitled[0].id },
      })
    }

    // Group empty fields by finding so the subtitle can name every one,
    // e.g. "JWT Algorithm Confusion" · Description, Impact — not just the
    // first. The label count and the subtitle must agree.
    const emptyByFinding = new Map() // findingId -> { findingId, title, fields:[label], firstFieldKey }
    let emptyFieldCount = 0
    for (const f of findings) {
      if (!f.title) continue
      const hiddenFields = f.hiddenFields || []
      const visibleFields = findingFields.filter(ff => !hiddenFields.includes(ff.key))
      for (const ff of visibleFields) {
        if (!f[ff.key] || f[ff.key] === '<p></p>') {
          emptyFieldCount++
          if (!emptyByFinding.has(f.id)) {
            emptyByFinding.set(f.id, { findingId: f.id, title: f.title, fields: [], firstFieldKey: ff.key })
          }
          emptyByFinding.get(f.id).fields.push(ff.label)
        }
      }
    }
    if (emptyFieldCount > 0) {
      const groups = [...emptyByFinding.values()]
      const first = groups[0]
      // Flat list of names: just field labels when a single finding is
      // affected, qualified with the finding title when several are.
      const names = groups.length === 1
        ? groups[0].fields
        : groups.flatMap(g => g.fields.map(f => `${f} (${g.title})`))
      const MAX = 6
      const shown = names.slice(0, MAX)
      const more = names.length - shown.length
      items.push({
        id: 'empty-finding-fields', status: 'warn', count: emptyFieldCount,
        label: `${emptyFieldCount} empty finding field${emptyFieldCount > 1 ? 's' : ''}`,
        subtitle: shown.join(' · ') + (more > 0 ? ` · +${more} more` : ''),
        focus: { tab: 'findings', findingId: first.findingId, fieldKey: first.firstFieldKey },
      })
    } else if (findings.length > 0 && untitled.length === 0) {
      items.push({
        id: 'finding-fields', status: 'ok',
        label: 'All finding fields filled',
        subtitle: `${findings.length} finding${findings.length !== 1 ? 's' : ''} complete`,
      })
    }

    // -- Template
    if (!templateId) {
      items.push({
        id: 'template', status: 'warn', count: 1,
        label: 'No template selected',
        subtitle: 'Pick a DOCX template in Metadata',
        focus: { tab: 'metadata' },
      })
    }

    const passed = items.filter(i => i.status === 'ok').length
    const warnItems = items.filter(i => i.status === 'warn')
    // Header counts individual issues (1 metadata + 2 fields = 3), not rows.
    const problemCount = warnItems.reduce((n, i) => n + (i.count || 1), 0)
    return { items, passed, warn: warnItems.length, problemCount, total: items.length, ready: warnItems.length === 0 }
  }

  // Manual flush — surfaced as the SaveIndicator's retry click when a
  // save errors, and called before exports so the DOCX always reflects
  // the latest unsaved keystroke.
  const flushAllSaves = useCallback(() => {
    reportAutoSave.flush()
    contentFlushRef.current?.()
    findingsFlushRef.current?.()
  }, [reportAutoSave])

  // Readiness modal — only opens when there's something to review.
  const [readinessOpen, setReadinessOpen] = useState(false)

  // Dropdown's "Export as DOCX" entry: check readiness first; if anything
  // would warn, open the modal so the user can fix-or-export. If we're
  // clean, just export directly.
  const handleExportDocx = () => {
    setExportDropdownOpen(false)
    const readiness = getExportReadiness()
    if (readiness.warn > 0) {
      setReadinessOpen(true)
      return
    }
    doExportDocx()
  }

  // Called from the readiness modal when the user clicks a "jump to fix"
  // row. Switches to the right tab and stages a pending focus payload
  // that the sidebar consumes on its next render.
  const handleReadinessFix = (focus) => {
    setReadinessOpen(false)
    if (focus.tab && focus.tab !== activeTab) switchTab(focus.tab)
    setPendingFocus(focus)
  }

  const doExportDocx = async () => {
    setReadinessOpen(false)
    flushAllSaves()
    try {
      const blob = await exportReportDocx(id, templateId)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${title || 'report'}.docx`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Export failed:', err)
      toast.error(err.message || 'Export failed')
    }
  }

  const copyTemplateSyntax = async () => {
    const syntax = generateTemplateSyntax()
    setExportDropdownOpen(false)
    try {
      await navigator.clipboard.writeText(syntax)
      // Toast, not an in-dropdown label — the dropdown closes on click,
      // so a "Copied!" label there would never be seen.
      toast.success('Template syntax copied to clipboard')
    } catch (err) {
      console.error('Failed to copy:', err)
      toast.error('Failed to copy to clipboard')
    }
  }

  const addField = (fieldId) => {
    setFields([...fields, { id: fieldId || Date.now(), name: '', type: 'text', value: '' }])
  }

  const updateField = (fieldId, key, value) => {
    if (key === 'name' && value.trim()) {
      const isDuplicate = fields.some(f => f.id !== fieldId && f.name.toLowerCase().trim() === value.toLowerCase().trim())
      if (isDuplicate) {
        toast.error('A field with this name already exists')
        return
      }
    }
    const updatedFields = fields.map(f => f.id === fieldId ? { ...f, [key]: value } : f)
    setFields(updatedFields)
    // Draft rows (no name yet) stay in the UI but aren't persisted.
    if (!isReadOnly) reportAutoSave.save({ fields: updatedFields.filter(f => (f.name || '').trim()) })
  }

  const removeField = async (fieldId) => {
    const updated = fields.filter(f => f.id !== fieldId)
    setFields(updated)
    await updateReport(id, { fields: updated.filter(f => (f.name || '').trim()) })
  }

  const handleClientSelect = (selectedClient) => {
    if (selectedClient === '__new__') {
      setIsEditingClient(true)
      setClient('')
    } else {
      setClient(selectedClient)
      setIsEditingClient(false)
      if (!isReadOnly) reportAutoSave.save({ client: selectedClient })
    }
    setClientDropdownOpen(false)
  }

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-2 border-lavender border-t-transparent rounded-full animate-spin" />
        </div>
      </Layout>
    )
  }

  return (
    <Layout>
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex-1 min-w-0 mr-4">
            {isLockedByOther('meta-title') && (
              <span className="text-xs text-warning mb-1 block">{isLockedByOther('meta-title').name} is editing</span>
            )}
            <input
              type="text"
              value={title}
              onChange={(e) => { setTitle(e.target.value); if (!isReadOnly) reportAutoSave.save({ title: e.target.value }) }}
              readOnly={isReadOnly || !!isLockedByOther('meta-title')}
              onFocus={() => { if (!isReadOnly) acquireLock('meta-title') }}
              onBlur={() => { if (!isReadOnly) releaseLock('meta-title') }}
              title={isReadOnly ? undefined : 'Click to edit report title'}
              className="w-full text-2xl font-semibold text-text bg-transparent outline-none placeholder:text-text-muted rounded px-2 -mx-2 py-1 -my-1 border border-transparent hover:border-border hover:bg-hover/40 focus:border-lavender/40 focus:bg-transparent transition-colors read-only:hover:bg-transparent read-only:hover:border-transparent read-only:cursor-default"
              placeholder="Report title..."
            />
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3">
            <SaveIndicator
              status={combinedSaveStatus}
              lastSavedAt={combinedLastSavedAt}
              onRetry={flushAllSaves}
            />
            <PresenceIndicator users={presenceUsers} currentUserId={currentUser?.id} />
            {/* Open comments count; click cycles through open threads */}
            {(() => {
              const openCount = Object.values(comments).flat().filter(c => !c.resolved).length
              return (
                <button
                  onClick={cycleComment}
                  className="relative p-2 rounded-lg transition-colors text-text-muted hover:text-lavender hover:bg-lavender/5"
                  title={openCount > 0 ? `${openCount} open comment${openCount !== 1 ? 's' : ''}` : 'No open comments'}
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                  {openCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center text-[10px] font-bold bg-lavender text-white rounded-full px-1">
                      {openCount}
                    </span>
                  )}
                </button>
              )
            })()}
            {/* Export */}
            <div className="relative">
              <button
                ref={exportDropdownRef}
                onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
                className="h-11 px-4 bg-lavender text-white rounded-xl text-sm font-medium hover:bg-lavender-dark transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Export
                <svg className={`w-4 h-4 transition-transform ${exportDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              <DropdownMenu
                isOpen={exportDropdownOpen}
                onClose={() => setExportDropdownOpen(false)}
                triggerRef={exportDropdownRef}
                align="right"
              >
                <div className="w-56 bg-surface border border-border rounded-xl shadow-lg overflow-hidden">
                  <div className="py-1">
                    <button
                      onClick={handleExportDocx}
                      className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                    >
                      <svg className="w-4 h-4 text-blue-500" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zm-1 2l5 5h-5V4zM9 13h6v1H9v-1zm0 2h6v1H9v-1zm0 2h4v1H9v-1z" />
                      </svg>
                      Export as DOCX
                    </button>
                    <div className="border-t border-border my-1" />
                    <button
                      onClick={copyTemplateSyntax}
                      className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                    >
                      <svg className="w-4 h-4 text-lavender" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                      </svg>
                      Copy Template Syntax
                    </button>
                  </div>
                </div>
              </DropdownMenu>

              {readinessOpen && (
                <ExportReadinessPanel
                  readiness={getExportReadiness()}
                  templateLabel={reportTemplates.find(t => t.id === templateId)?.title}
                  onFix={handleReadinessFix}
                  onExport={doExportDocx}
                  onClose={() => setReadinessOpen(false)}
                />
              )}
            </div>

            {/* Save button removed in Phase 3 polish — autosave handles everything;
                the SaveIndicator above carries the full save story. */}
          </div>
        </div>

      <div className="animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
        {/* Tabs */}
        <div className="flex items-center gap-1 mb-6 border-b border-border">
          <button
            onClick={() => switchTab('metadata')}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'metadata'
                ? 'border-lavender text-lavender'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            Metadata
            <span className={`text-xs px-1.5 py-0.5 rounded ${activeTab === 'metadata' ? 'bg-lavender/20' : 'bg-hover'}`}>{fields.length}</span>
          </button>
          <button
            onClick={() => switchTab('content')}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'content'
                ? 'border-lavender text-lavender'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            Content
            <span className={`text-xs px-1.5 py-0.5 rounded ${activeTab === 'content' ? 'bg-lavender/20' : 'bg-hover'}`}>{sections.length}</span>
          </button>
          <button
            onClick={() => switchTab('findings')}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'findings'
                ? 'border-lavender text-lavender'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            Findings
            <span className={`text-xs px-1.5 py-0.5 rounded ${activeTab === 'findings' ? 'bg-lavender/20' : 'bg-hover'}`}>{findings.length}</span>
          </button>
          <button
            onClick={() => switchTab('activity')}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'activity'
                ? 'border-lavender text-lavender'
                : 'border-transparent text-text-muted hover:text-text'
            }`}
          >
            Activity
          </button>
        </div>

        {/* Tab Content */}
        <div key={activeTab} className="animate-tab-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-tab-in')}>
          {activeTab === 'metadata' ? (
            <MetadataTab
              fields={fields} addField={addField} updateField={updateField} removeField={removeField}
              client={client} setClient={setClient} existingClients={existingClients}
              isEditingClient={isEditingClient} setIsEditingClient={setIsEditingClient}
              handleClientSelect={handleClientSelect} clientDropdownRef={clientDropdownRef}
              clientDropdownOpen={clientDropdownOpen} setClientDropdownOpen={setClientDropdownOpen}
              status={status} reportStatuses={reportStatuses} onStatusChange={handleStatusChange}
              templateId={templateId} setTemplateId={setTemplateId} reportTemplates={reportTemplates}
              isReadOnly={isReadOnly}
              assignees={assignees} setAssignees={setAssignees} assignableUsers={assignableUsers}
              canManageAssignees={canManageAssignees(assignees)} reportId={id} createdBy={createdBy} toast={toast}
              reportAutoSave={reportAutoSave}
              acquireLock={acquireLock} releaseLock={releaseLock} isLockedByOther={isLockedByOther}
            />
          ) : activeTab === 'content' ? (
            <ContentTabSidebar sections={sections} setSections={setSections} reportId={id} toast={toast} isReadOnly={isReadOnly} aiEnabled={aiEnabled} comments={comments} onAddComment={addComment} onToggleResolve={toggleResolve} onDeleteComment={deleteComment} currentUserId={currentUser?.id} focusedCommentKey={focusedCommentKey} onAutoSaveStatus={setContentSaveInfo} flushRef={contentFlushRef} acquireLock={acquireLock} releaseLock={releaseLock} isLockedByOther={isLockedByOther} pendingFocus={pendingFocus} onFocusConsumed={() => setPendingFocus(null)} />
          ) : activeTab === 'findings' ? (
            <FindingsTabSidebar findings={findings} setFindings={setFindings} reportId={id} findingFields={findingFields} severityColorSettings={severityColorSettings} toast={toast} isReadOnly={isReadOnly} aiEnabled={aiEnabled} comments={comments} onAddComment={addComment} onToggleResolve={toggleResolve} onDeleteComment={deleteComment} currentUserId={currentUser?.id} focusedCommentKey={focusedCommentKey} onAutoSaveStatus={setFindingSaveInfo} flushRef={findingsFlushRef} acquireLock={acquireLock} releaseLock={releaseLock} isLockedByOther={isLockedByOther} pendingFocus={pendingFocus} onFocusConsumed={() => setPendingFocus(null)} />
          ) : (
            <ActivityTab events={activityEvents} loading={activityLoading} hasMore={activityHasMore} onLoadMore={loadMoreActivity} />
          )}
        </div>

        {/* Export warning modal removed — replaced by ExportReadinessPanel
            opened from the toolbar's Export button. Click-to-fix rows
            replace the "Cancel / Export Anyway" binary choice. */}
      </div>
    </Layout>
  )
}

function ContentTabSidebar({ sections, setSections, reportId, toast, isReadOnly, aiEnabled, comments, onAddComment, onToggleResolve, onDeleteComment, currentUserId, focusedCommentKey, onAutoSaveStatus, flushRef, acquireLock, releaseLock, isLockedByOther, pendingFocus, onFocusConsumed }) {
  const [selectedSection, setSelectedSection] = useState(sections[0]?.id || null)

  // Consume a pending focus request from the export-readiness panel.
  useEffect(() => {
    if (pendingFocus?.tab === 'content' && pendingFocus.sectionId) {
      setSelectedSection(pendingFocus.sectionId)
      onFocusConsumed?.()
    }
  }, [pendingFocus, onFocusConsumed])

  const [deleteModal, setDeleteModal] = useState(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [addingSection, setAddingSection] = useState(false)
  const [newSectionName, setNewSectionName] = useState('')
  const sectionMenuRef = useRef(null)
  const [draggedIndex, setDraggedIndex] = useState(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)
  const isDragging = useRef(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [commentPanelKey, setCommentPanelKey] = useState(null)
  const [commentPanelOpen, setCommentPanelOpen] = useState(false)

  // Ref to track current selection for lock cleanup (avoids stale closures)
  const selectedSectionRef = useRef(selectedSection)
  useEffect(() => { selectedSectionRef.current = selectedSection }, [selectedSection])

  // Auto-save hooks for section content and title
  const contentAutoSave = useAutoSave(
    useCallback(({ sectionId, content }) =>
      sectionsApi.updateSection(reportId, sectionId, { content }), [reportId]),
  )
  const titleAutoSave = useAutoSave(
    useCallback(({ sectionId, title }) =>
      sectionsApi.updateSection(reportId, sectionId, { title }), [reportId]),
  )

  // Report combined save info to parent (status + last-saved timestamp).
  useEffect(() => {
    const status = contentAutoSave.status !== 'idle' ? contentAutoSave.status : titleAutoSave.status
    const lastSavedAt = Math.max(contentAutoSave.lastSavedAt || 0, titleAutoSave.lastSavedAt || 0) || null
    onAutoSaveStatus({ status, lastSavedAt })
  }, [contentAutoSave.status, contentAutoSave.lastSavedAt, titleAutoSave.status, titleAutoSave.lastSavedAt, onAutoSaveStatus])

  // Register flush for parent to call on tab switch
  useEffect(() => {
    flushRef.current = () => { contentAutoSave.flush(); titleAutoSave.flush() }
    return () => { flushRef.current = null }
  }, [flushRef, contentAutoSave, titleAutoSave])

  // Acquire lock for initially selected section on mount
  useEffect(() => {
    if (selectedSection && !isReadOnly) acquireLock(`section-${selectedSection}`)
    return () => {
      if (selectedSectionRef.current) releaseLock(`section-${selectedSectionRef.current}`)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Flush pending saves before switching sections
  const switchSection = useCallback((sectionId) => {
    contentAutoSave.flush()
    titleAutoSave.flush()
    const prev = selectedSectionRef.current
    // Acquire new lock FIRST to prevent icon blink, then release old
    if (sectionId && !isReadOnly) acquireLock(`section-${sectionId}`)
    if (prev && prev !== sectionId) releaseLock(`section-${prev}`)
    setSelectedSection(sectionId)
    // If comment panel is open, switch it to the new section
    if (commentPanelOpen && sectionId) {
      setCommentPanelKey(`section-${sectionId}`)
    }
  }, [contentAutoSave, titleAutoSave, acquireLock, releaseLock, isReadOnly, commentPanelOpen])

  const toggleCommentPanel = (key) => {
    if (commentPanelKey === key && commentPanelOpen) {
      setCommentPanelOpen(false)
    } else {
      setCommentPanelKey(key)
      setCommentPanelOpen(true)
    }
  }

  const handleCommentPanelClosed = () => {
    setCommentPanelKey(null)
    setCommentPanelOpen(false)
  }

  // React to parent cycling to a section comment
  useEffect(() => {
    const key = focusedCommentKey?.key
    if (key && key.startsWith('section-')) {
      const sectionId = key.slice('section-'.length)
      const section = sections.find(s => s.id === sectionId)
      if (section) {
        switchSection(sectionId)
        setCommentPanelKey(key)
        setCommentPanelOpen(true)
      }
    }
  }, [focusedCommentKey])

  const currentSection = sections.find(s => s.id === selectedSection)

  const handleGenerate = async (sectionId, mode) => {
    setIsGenerating(true)
    try {
      const { content } = await aiApi.generate({
        type: 'section',
        reportId,
        sectionId,
        mode,
      })
      updateSectionContent(sectionId, content)
    } catch (err) {
      toast.error(err.message || 'AI generation failed')
    }
    setIsGenerating(false)
  }

  const handleDragStart = (e, index) => {
    isDragging.current = true
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    setTimeout(() => {
      e.target.style.opacity = '0.5'
    }, 0)
  }

  const handleDragOver = (e, index) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'

    const rect = e.currentTarget.getBoundingClientRect()
    const midpoint = rect.top + rect.height / 2
    const insertBefore = e.clientY < midpoint

    const newDropIndex = insertBefore ? index : index + 1
    if (newDropIndex !== dragOverIndex && draggedIndex !== null) {
      setDragOverIndex(newDropIndex)
    }
  }

  const handleDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragOverIndex(null)
    }
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    if (draggedIndex === null || dragOverIndex === null) return

    let targetIndex = dragOverIndex
    if (draggedIndex < targetIndex) {
      targetIndex -= 1
    }

    if (draggedIndex !== targetIndex) {
      const newSections = [...sections]
      const [draggedSection] = newSections.splice(draggedIndex, 1)
      newSections.splice(targetIndex, 0, draggedSection)
      setSections(newSections)

      // Persist reorder
      try {
        await sectionsApi.reorderSections(reportId, newSections.map(s => s.id))
      } catch (err) {
        console.error('Failed to reorder sections:', err)
        toast.error('Failed to reorder sections')
      }
    }

    isDragging.current = false
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  const handleDragEnd = (e) => {
    e.target.style.opacity = '1'
    isDragging.current = false
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  const addSection = async (name) => {
    const title = name?.trim() || 'Untitled Section'
    const isDuplicate = sections.some(s => s.title.toLowerCase().trim() === title.toLowerCase())
    if (isDuplicate) {
      toast.error('A section with this name already exists')
      return
    }
    setAddingSection(false)
    setNewSectionName('')
    try {
      const newSection = await sectionsApi.createSection(reportId, {
        title,
        content: ''
      })
      setSections(prev => [...prev, newSection])
      switchSection(newSection.id)
    } catch (err) {
      console.error('Failed to create section:', err)
      toast.error(err.message || 'Failed to create section')
    }
  }

  const updateSectionContent = (sectionId, content) => {
    setSections(sections.map(s => s.id === sectionId ? { ...s, content } : s))
    if (!isReadOnly) contentAutoSave.save({ sectionId, content })
  }

  const updateSectionTitle = (sectionId, sectionTitle) => {
    if (sectionTitle.trim()) {
      const isDuplicate = sections.some(s => s.id !== sectionId && s.title.toLowerCase().trim() === sectionTitle.toLowerCase().trim())
      if (isDuplicate) {
        toast.error('A section with this name already exists')
        return
      }
    }
    setSections(sections.map(s => s.id === sectionId ? { ...s, title: sectionTitle } : s))
    if (!isReadOnly) titleAutoSave.save({ sectionId, title: sectionTitle })
  }

  const deleteSection = async (sectionId) => {
    try {
      await sectionsApi.deleteSection(reportId, sectionId)
      const newSections = sections.filter(s => s.id !== sectionId)
      setSections(newSections)
      if (selectedSection === sectionId) {
        // Release lock on deleted section, switch to first remaining
        releaseLock(`section-${sectionId}`)
        if (newSections.length > 0) {
          switchSection(newSections[0].id)
        } else {
          setSelectedSection(null)
        }
      }
    } catch (err) {
      console.error('Failed to delete section:', err)
      toast.error(err.message || 'Failed to delete section')
    }
  }

  return (
    <div className="flex gap-4 min-h-[500px]">
      {/* Left Sidebar */}
      <div className={`flex-shrink-0 transition-all duration-300 ease-out ${sidebarCollapsed ? 'w-10' : 'w-80'}`}>
        {sidebarCollapsed ? (
          <button
            onClick={() => setSidebarCollapsed(false)}
            className="w-10 h-10 flex items-center justify-center bg-surface border border-border rounded-xl text-text-muted hover:text-lavender hover:border-lavender/50 hover:scale-110 transition-all duration-200"
            title="Show sections"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        ) : (
          <div className="bg-surface border border-border rounded-xl animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
            {/* Sidebar Header */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between min-h-[52px]">
              <h3 className="text-sm font-medium text-text">Sections</h3>
              <button
                onClick={() => setSidebarCollapsed(true)}
                className="p-1.5 rounded-lg text-text-muted hover:text-lavender hover:bg-hover hover:scale-110 transition-all duration-200"
                title="Hide sections"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                </svg>
              </button>
            </div>

          {/* Section List */}
          <div
            className="p-2 max-h-[400px] overflow-y-auto"
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {sections.map((section, index) => (
              <div key={section.id}>
                {/* Drop indicator line */}
                {dragOverIndex === index && draggedIndex !== index && (
                  <div className="h-0.5 bg-lavender rounded-full mx-2 my-1" />
                )}
                <div
                  draggable={!isReadOnly}
                  onDragStart={(e) => !isReadOnly && handleDragStart(e, index)}
                  onDragOver={(e) => !isReadOnly && handleDragOver(e, index)}
                  onDragEnd={!isReadOnly ? handleDragEnd : undefined}
                  onClick={() => { if (!isDragging.current) switchSection(section.id) }}
                  className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    selectedSection === section.id
                      ? 'bg-lavender/10 text-lavender'
                      : 'text-text hover:bg-hover'
                  } ${draggedIndex === index ? 'opacity-40 scale-95' : ''}`}
                >
                  {/* Drag Handle */}
                  {!isReadOnly && <div className="text-text-muted hover:text-text cursor-grab active:cursor-grabbing">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                    </svg>
                  </div>}

                  {/* Number */}
                  <span className="text-xs font-medium text-text-muted w-5">
                    {index + 1}.
                  </span>

                  {/* Title */}
                  <span className="flex-1 text-sm font-medium truncate">{section.title}</span>

                  {/* Has content indicator */}
                  {section.content && (
                    <div className="w-1.5 h-1.5 rounded-full bg-lavender" />
                  )}

                  {/* Lock indicator */}
                  {isLockedByOther(`section-${section.id}`) && (
                    <Tooltip text={`${isLockedByOther(`section-${section.id}`).name} is editing`}>
                      <span className="w-5 h-5 rounded-full bg-warning/15 text-warning text-[9px] font-bold flex items-center justify-center flex-shrink-0">
                        {isLockedByOther(`section-${section.id}`).name.charAt(0)}
                      </span>
                    </Tooltip>
                  )}

                  {/* Unresolved comment indicator */}
                  {(comments[`section-${section.id}`] || []).some(c => !c.resolved) && (
                    <svg className="w-3.5 h-3.5 text-lavender flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                  )}
                </div>
                {/* Drop indicator for last position */}
                {index === sections.length - 1 && dragOverIndex === sections.length && (
                  <div className="h-0.5 bg-lavender rounded-full mx-2 my-1" />
                )}
              </div>
            ))}
          </div>

          {/* Add Section */}
          {!isReadOnly && (
            <div className="p-2 border-t border-border">
              {addingSection ? (
                <div className="flex items-center gap-1 px-3 py-1.5 animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
                  <input
                    type="text"
                    value={newSectionName}
                    onChange={(e) => setNewSectionName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addSection(newSectionName)
                      if (e.key === 'Escape') { setAddingSection(false); setNewSectionName('') }
                    }}
                    placeholder="Section name..."
                    className="flex-1 text-sm bg-transparent border-b border-border text-text placeholder:text-text-muted outline-none focus:border-lavender py-0.5"
                    autoFocus
                  />
                  <button
                    onClick={() => addSection(newSectionName)}
                    className="text-lavender hover:text-lavender-light p-0.5"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </button>
                  <button
                    onClick={() => { setAddingSection(false); setNewSectionName('') }}
                    className="text-text-muted hover:text-text p-0.5"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setAddingSection(true)}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Add Section
                </button>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Main Editor Area */}
      <div className="flex-1 bg-surface border border-border rounded-xl overflow-hidden">
        {currentSection ? (() => {
          const sectionLock = isLockedByOther(`section-${currentSection.id}`)
          return (
          <div className="h-full flex flex-col">
            {/* Lock Warning Banner */}
            {sectionLock && (
              <div className="px-4 py-2 bg-warning/10 text-warning text-sm flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                {sectionLock.name} is editing this section
              </div>
            )}
            {/* Editor Header */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between min-h-[52px]">
              <input
                type="text"
                value={currentSection.title}
                onChange={(e) => updateSectionTitle(currentSection.id, e.target.value)}
                readOnly={isReadOnly || !!sectionLock}
                className="text-sm font-medium text-text bg-transparent border-0 outline-none focus:ring-0 flex-1"
                placeholder="Section title..."
              />
              <div className="flex items-center gap-1">
                {(() => {
                  const key = `section-${currentSection.id}`
                  const count = (comments[key] || []).filter(c => !c.resolved).length
                  return (
                    <CommentBadge
                      count={count}
                      isOpen={commentPanelKey === key}
                      onClick={() => toggleCommentPanel(key)}
                    />
                  )
                })()}
                {!isReadOnly && (
                  <div className="relative">
                    <button
                      ref={sectionMenuRef}
                      onClick={() => setMenuOpen(!menuOpen)}
                      className="p-1.5 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors"
                    >
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                        <circle cx="5" cy="12" r="2" />
                        <circle cx="12" cy="12" r="2" />
                        <circle cx="19" cy="12" r="2" />
                      </svg>
                    </button>

                    <DropdownMenu
                      isOpen={menuOpen}
                      onClose={() => setMenuOpen(false)}
                      triggerRef={sectionMenuRef}
                      align="right"
                    >
                      <div className="w-52 bg-surface border border-border rounded-xl shadow-lg overflow-hidden">
                        <div className="py-1">
                          <button
                            onClick={() => {
                              copyToClipboard(`{{sections.${toSnakeCase(currentSection.title)}}}`, toast)
                              setMenuOpen(false)
                            }}
                            className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            </svg>
                            Copy template syntax
                          </button>
                          <button
                            onClick={() => {
                              setDeleteModal(currentSection)
                              setMenuOpen(false)
                            }}
                            className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                            Delete section
                          </button>
                        </div>
                      </div>
                    </DropdownMenu>
                  </div>
                )}
              </div>
            </div>

            {/* Editor Content */}
            <div className="flex-1 flex flex-col min-h-[400px]">
              <RichTextEditor
                key={currentSection.id}
                content={currentSection.content}
                onChange={(content) => updateSectionContent(currentSection.id, content)}
                placeholder="Start writing..."
                onGenerate={!isReadOnly && aiEnabled ? (mode) => handleGenerate(currentSection.id, mode) : undefined}
                isGenerating={isGenerating}
                editable={!isReadOnly && !sectionLock}
                reportId={reportId}
                onImageUploaded={(html) => {
                  if (html) sectionsApi.updateSection(reportId, currentSection.id, { content: html }).catch(() => {})
                }}
              />
            </div>
          </div>
          )
        })() : (
          <div className="h-full flex items-center justify-center text-text-muted">
            Select a section to edit
          </div>
        )}
      </div>

      {/* Comment panel */}
      {commentPanelKey && (
        <CommentPanel
          itemKey={commentPanelKey}
          open={commentPanelOpen}
          comments={comments}
          onAddComment={onAddComment}
          onToggleResolve={onToggleResolve}
          onDeleteComment={onDeleteComment}
          currentUserId={currentUserId}
          onRequestClose={() => setCommentPanelOpen(false)}
          onClosed={handleCommentPanelClosed}
          isReadOnly={isReadOnly}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deleteModal}
        onClose={() => setDeleteModal(null)}
        onConfirm={() => deleteSection(deleteModal.id)}
        title="Delete Section"
        message={`Are you sure you want to delete "${deleteModal?.title}"? This action cannot be undone.`}
        confirmLabel="Delete"
        danger
      />

    </div>
  )
}

function MetadataTab({ fields, addField, updateField, removeField, client, setClient, existingClients, isEditingClient, setIsEditingClient, handleClientSelect, clientDropdownRef, clientDropdownOpen, setClientDropdownOpen, status, reportStatuses, onStatusChange, templateId, setTemplateId, reportTemplates, isReadOnly, assignees, setAssignees, assignableUsers, canManageAssignees, reportId, createdBy, toast, reportAutoSave, acquireLock, releaseLock, isLockedByOther }) {
  const [deleteModal, setDeleteModal] = useState(null)
  const [menuOpenId, setMenuOpenId] = useState(null)
  const [newFieldId, setNewFieldId] = useState(null)
  const [typeDropdownId, setTypeDropdownId] = useState(null)
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false)
  const [templateDropdownOpen, setTemplateDropdownOpen] = useState(false)
  const [clientSearch, setClientSearch] = useState('')
  const [assigneeDropdownOpen, setAssigneeDropdownOpen] = useState(false)

  // Track focused metadata field for cleanup on unmount (blur may not fire)
  const activeMetaLock = useRef(null)
  useEffect(() => {
    return () => {
      if (activeMetaLock.current) releaseLock(activeMetaLock.current)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddAssignee = async (userId) => {
    setAssigneeDropdownOpen(false)
    const newIds = [...assignees.map(a => a.id), userId]
    try {
      const result = await updateReportAssignees(reportId, newIds)
      setAssignees(result.assignees)
    } catch (err) {
      toast.error(err.message || 'Failed to update assignees')
    }
  }

  const handleRemoveAssignee = async (userId) => {
    const newIds = assignees.filter(a => a.id !== userId).map(a => a.id)
    try {
      const result = await updateReportAssignees(reportId, newIds)
      setAssignees(result.assignees)
    } catch (err) {
      toast.error(err.message || 'Failed to update assignees')
    }
  }

  const unassignedUsers = assignableUsers.filter(u => !assignees.some(a => a.id === u.id))

  const currentStatusColor = reportStatuses.find(s => s.key === status)?.color || '#6B7280'

  const handleAddField = () => {
    const fieldId = Date.now()
    setNewFieldId(fieldId)
    addField(fieldId)
    setTimeout(() => setNewFieldId(null), 300)
  }

  return (
    <div className="space-y-4">
      {/* Client, Template, Status, Assignees — 2×2 grid */}
      <div className="grid grid-cols-2 gap-4">
        {/* Client */}
        <div className="bg-surface border border-border rounded-xl">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="text-sm font-medium text-text">Client</h3>
          </div>
          <div className="p-4">
            {isLockedByOther('meta-client') && (
              <span className="text-xs text-warning mb-1 block">{isLockedByOther('meta-client').name} is editing</span>
            )}
            {isReadOnly || isLockedByOther('meta-client') ? (
              <div className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text">
                {client || 'No client'}
              </div>
            ) : isEditingClient ? (
              <input
                type="text"
                value={client}
                onChange={(e) => { setClient(e.target.value); if (!isReadOnly) reportAutoSave.save({ client: e.target.value }) }}
                placeholder="Enter client name"
                className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                autoFocus
                onFocus={() => { acquireLock('meta-client'); activeMetaLock.current = 'meta-client' }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && client.trim()) { releaseLock('meta-client'); activeMetaLock.current = null; setIsEditingClient(false) }
                  if (e.key === 'Escape') { releaseLock('meta-client'); activeMetaLock.current = null; setIsEditingClient(false) }
                }}
                onBlur={() => { releaseLock('meta-client'); activeMetaLock.current = null; if (client.trim()) setIsEditingClient(false) }}
              />
            ) : (
              <div className="relative">
                <button
                  ref={clientDropdownRef}
                  onClick={() => setClientDropdownOpen(!clientDropdownOpen)}
                  className="w-full flex items-center justify-between px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text hover:border-lavender/50 transition-colors cursor-pointer"
                >
                  <span className="truncate">{client || 'Select client'}</span>
                  <svg className="w-3.5 h-3.5 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                <DropdownMenu
                  isOpen={clientDropdownOpen}
                  onClose={() => { setClientDropdownOpen(false); setClientSearch('') }}
                  triggerRef={clientDropdownRef}
                  align="left"
                >
                  <div className="w-56 bg-surface border border-border rounded-xl shadow-lg overflow-hidden">
                    <button
                      onClick={() => handleClientSelect('__new__')}
                      className="w-full px-4 py-2.5 text-sm text-left text-lavender hover:bg-hover transition-colors flex items-center gap-2"
                    >
                      <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                      Add new client
                    </button>
                    {existingClients.length > 0 && (() => {
                      const filtered = existingClients.filter(c => c.toLowerCase().includes(clientSearch.trim().toLowerCase()))
                      return (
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
                      )
                    })()}
                  </div>
                </DropdownMenu>
              </div>
            )}
          </div>
        </div>

        {/* Template */}
        <div className="bg-surface border border-border rounded-xl">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="text-sm font-medium text-text">Template</h3>
          </div>
          <div className="p-4">
            <div className="relative">
              <button
                onClick={() => !isReadOnly && setTemplateDropdownOpen(!templateDropdownOpen)}
                disabled={isReadOnly}
                className={`w-full flex items-center justify-between px-3 py-2 text-sm bg-bg border rounded-lg transition-colors ${isReadOnly ? 'cursor-default' : 'hover:border-lavender/50 cursor-pointer'} ${!templateId ? 'border-warning/50' : 'border-border'}`}
              >
                <span className={templateId ? 'truncate text-text' : 'text-warning'}>
                  {reportTemplates.find(t => t.id === templateId)?.title || 'Template deleted — select a new one'}
                </span>
                <svg className="w-3.5 h-3.5 text-text-muted flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {templateDropdownOpen && (
                <>
                  <Backdrop onClick={() => setTemplateDropdownOpen(false)} />
                  <div className="absolute left-0 top-full mt-1 w-full bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                    <div className="max-h-52 overflow-y-auto">
                      {reportTemplates.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => { setTemplateId(t.id); setTemplateDropdownOpen(false); if (!isReadOnly) reportAutoSave.save({ templateId: t.id }) }}
                          className={`w-full px-4 py-2.5 text-sm text-left transition-colors ${
                            templateId === t.id ? 'bg-lavender/10 text-lavender' : 'text-text hover:bg-hover'
                          }`}
                        >
                          {t.title}
                        </button>
                      ))}
                      {reportTemplates.length === 0 && (
                        <p className="px-4 py-2.5 text-sm text-text-muted">No templates available</p>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Status */}
        <div className="bg-surface border border-border rounded-xl">
          <div className="px-4 py-3 border-b border-border">
            <h3 className="text-sm font-medium text-text">Status</h3>
          </div>
          <div className="p-4">
            <div className="relative">
              <button
                onClick={() => !isReadOnly && setStatusDropdownOpen(!statusDropdownOpen)}
                disabled={isReadOnly}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg border border-border transition-colors ${isReadOnly ? 'cursor-default' : 'hover:border-lavender/50 cursor-pointer'}`}
                style={{ backgroundColor: `${currentStatusColor}1A` }}
              >
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: currentStatusColor }} />
                <span className="flex-1 text-left font-medium truncate" style={{ color: currentStatusColor }}>
                  {reportStatuses.find(s => s.key === status)?.label || status}
                </span>
                <svg className={`w-3.5 h-3.5 text-text-muted flex-shrink-0 transition-transform ${statusDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {statusDropdownOpen && (
                <>
                  <Backdrop onClick={() => setStatusDropdownOpen(false)} />
                  <div className="absolute left-0 top-full mt-1 w-44 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                    {reportStatuses.map((s) => (
                      <button
                        key={s.key}
                        onClick={() => { onStatusChange(s.key); setStatusDropdownOpen(false) }}
                        className="w-full px-3 py-2.5 text-sm text-left text-text transition-colors flex items-center justify-between hover:bg-hover"
                        style={status === s.key ? { backgroundColor: `${s.color}1A`, color: s.color } : {}}
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                          {s.label}
                        </span>
                        {status === s.key && (
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Assignees */}
        <div className="bg-surface border border-border rounded-xl">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h3 className="text-sm font-medium text-text">Assignees</h3>
          </div>
          <div className="p-4">
            <div className="flex flex-wrap gap-2">
              {assignees.map(a => (
                <span key={a.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 text-sm bg-lavender/10 text-lavender rounded-lg">
                  {a.name}
                  {canManageAssignees && a.id !== createdBy && (
                    <button
                      onClick={() => handleRemoveAssignee(a.id)}
                      className="hover:text-error transition-colors"
                      title="Remove assignee"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                  {a.id === createdBy && (
                    <span className="text-[10px] text-text-muted ml-0.5">creator</span>
                  )}
                </span>
              ))}
              {canManageAssignees && unassignedUsers.length > 0 && (
                <div className="relative">
                  <button
                    onClick={() => setAssigneeDropdownOpen(!assigneeDropdownOpen)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-sm text-text-muted hover:text-text border border-dashed border-border rounded-lg hover:border-lavender/50 transition-colors"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    Add
                  </button>

                  {assigneeDropdownOpen && (
                    <>
                      <Backdrop onClick={() => setAssigneeDropdownOpen(false)} />
                      <div className="absolute left-0 top-full mt-1 w-48 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                        <div className="max-h-52 overflow-y-auto">
                          {unassignedUsers.map(u => (
                            <button
                              key={u.id}
                              onClick={() => handleAddAssignee(u.id)}
                              className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center justify-between"
                            >
                              <span>{u.name}</span>
                              <span className="text-xs text-text-muted capitalize">{u.role}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fields */}
      <div className="bg-surface border border-border rounded-xl">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border">
        <h3 className="text-sm font-medium text-text">Fields</h3>
      </div>

      {/* Fields List */}
      <div className="p-4 space-y-3">
        {fields.length === 0 ? (
          <p className="text-sm text-text-muted py-4 text-center">No fields yet</p>
        ) : (
          fields.map((field) => {
            const fieldLock = isLockedByOther(`meta-field-${field.id}`)
            return (
            <div key={field.id} className={`${field.id === newFieldId ? 'animate-slide-in' : ''}`}>
              {fieldLock && <span className="text-xs text-warning mb-1 block">{fieldLock.name} is editing</span>}
              <div className="flex items-center gap-3">
              <input
                type="text"
                value={field.name}
                onChange={(e) => updateField(field.id, 'name', e.target.value)}
                readOnly={isReadOnly || !!fieldLock}
                onFocus={() => { if (!isReadOnly) { acquireLock(`meta-field-${field.id}`); activeMetaLock.current = `meta-field-${field.id}` } }}
                onBlur={() => { if (!isReadOnly) { releaseLock(`meta-field-${field.id}`); activeMetaLock.current = null } }}
                placeholder="Name"
                className="flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
              />
              {!isReadOnly && <div className="relative">
                <button
                  onClick={() => setTypeDropdownId(typeDropdownId === field.id ? null : field.id)}
                  className="w-24 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text hover:border-lavender/50 transition-colors cursor-pointer flex items-center justify-between"
                >
                  {field.type === 'date' ? 'Date' : 'Text'}
                  <svg className={`w-3 h-3 transition-transform ${typeDropdownId === field.id ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {typeDropdownId === field.id && (
                  <>
                    <Backdrop onClick={() => setTypeDropdownId(null)} />
                    <div className="absolute left-0 top-full mt-1 w-24 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                      {['text', 'date'].map((type) => (
                        <button
                          key={type}
                          onClick={() => {
                            updateField(field.id, 'type', type)
                            setTypeDropdownId(null)
                          }}
                          className={`w-full px-3 py-2 text-sm text-left transition-colors ${
                            field.type === type
                              ? 'bg-lavender/10 text-lavender'
                              : 'text-text hover:bg-hover'
                          }`}
                        >
                          {type === 'date' ? 'Date' : 'Text'}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>}
              {field.type === 'date' ? (
                <input
                  type="date"
                  value={field.value}
                  onChange={(e) => updateField(field.id, 'value', e.target.value)}
                  readOnly={isReadOnly || !!fieldLock}
                  onFocus={() => { if (!isReadOnly) { acquireLock(`meta-field-${field.id}`); activeMetaLock.current = `meta-field-${field.id}` } }}
                  onBlur={() => { if (!isReadOnly) { releaseLock(`meta-field-${field.id}`); activeMetaLock.current = null } }}
                  className="flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text focus:outline-none focus:border-lavender transition-colors"
                />
              ) : (
                <input
                  type="text"
                  value={field.value}
                  onChange={(e) => updateField(field.id, 'value', e.target.value)}
                  readOnly={isReadOnly || !!fieldLock}
                  onFocus={() => { if (!isReadOnly) { acquireLock(`meta-field-${field.id}`); activeMetaLock.current = `meta-field-${field.id}` } }}
                  onBlur={() => { if (!isReadOnly) { releaseLock(`meta-field-${field.id}`); activeMetaLock.current = null } }}
                  placeholder="Value"
                  className="flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                />
              )}
              {!isReadOnly && <div className="relative">
                <button
                  onClick={() => setMenuOpenId(menuOpenId === field.id ? null : field.id)}
                  className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                >
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                    <circle cx="5" cy="12" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="19" cy="12" r="2" />
                  </svg>
                </button>

                {menuOpenId === field.id && (
                  <>
                    <Backdrop onClick={() => setMenuOpenId(null)} />
                    <div className="absolute right-0 top-full mt-1 w-52 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                      <div className="py-1">
                        {field.name.trim() && (
                          <button
                            onClick={() => {
                              copyToClipboard(`{{${toSnakeCase(field.name)}}}`, toast)
                              setMenuOpenId(null)
                            }}
                            className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            </svg>
                            Copy template syntax
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setDeleteModal(field)
                            setMenuOpenId(null)
                          }}
                          className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Delete field
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>}
              </div>
            </div>
          )})
        )}
      </div>

      {/* Add Field Button */}
      {!isReadOnly && (
        <div className="p-2 border-t border-border">
          <button
            onClick={handleAddField}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add Field
          </button>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!deleteModal}
        onClose={() => setDeleteModal(null)}
        onConfirm={() => { removeField(deleteModal.id); setDeleteModal(null) }}
        title="Delete Field"
        message={`Are you sure you want to delete "${deleteModal?.name || 'this field'}"?`}
        confirmLabel="Delete"
        danger
      />
    </div>
    </div>
  )
}

const defaultSeverityColorMap = {
  critical: '#EF4444',
  high: '#F97316',
  medium: '#EAB308',
  low: '#22C55E',
  info: '#3B82F6',
}

function FindingsTabSidebar({ findings, setFindings, reportId, findingFields, severityColorSettings, toast, isReadOnly, aiEnabled, comments, onAddComment, onToggleResolve, onDeleteComment, currentUserId, focusedCommentKey, onAutoSaveStatus, flushRef, acquireLock, releaseLock, isLockedByOther, pendingFocus, onFocusConsumed }) {
  const sevColorMap = useMemo(() => {
    if (severityColorSettings?.length) {
      const map = {}
      for (const s of severityColorSettings) map[s.key] = s.color
      return map
    }
    return defaultSeverityColorMap
  }, [severityColorSettings])
  const firstFieldKey = findingFields[0]?.key || null
  const [selectedFinding, setSelectedFinding] = useState(findings[0]?.id || null)
  const [selectedField, setSelectedField] = useState(findings[0] ? firstFieldKey : null)
  const [expandedFindings, setExpandedFindings] = useState([findings[0]?.id].filter(Boolean))

  // Consume a pending focus request from the export-readiness panel.
  useEffect(() => {
    if (pendingFocus?.tab === 'findings' && pendingFocus.findingId) {
      setSelectedFinding(pendingFocus.findingId)
      setExpandedFindings(prev => prev.includes(pendingFocus.findingId) ? prev : [...prev, pendingFocus.findingId])
      if (pendingFocus.fieldKey) setSelectedField(pendingFocus.fieldKey)
      onFocusConsumed?.()
    }
  }, [pendingFocus, onFocusConsumed])

  const [deleteModal, setDeleteModal] = useState(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [draggedIndex, setDraggedIndex] = useState(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)
  const isDragging = useRef(false)
  const [severitySortDir, setSeveritySortDir] = useState(null) // null (db order) | 'desc' (critical first) | 'asc' (info first)
  const [addingFieldTo, setAddingFieldTo] = useState(null)
  const [newFieldName, setNewFieldName] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [deleteFieldModal, setDeleteFieldModal] = useState(null)
  const [cvssModalOpen, setCvssModalOpen] = useState(false)
  const [templateModalOpen, setTemplateModalOpen] = useState(false)
  const [duplicateModal, setDuplicateModal] = useState(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [severityDropdownOpen, setSeverityDropdownOpen] = useState(false)
  const [commentPanelKey, setCommentPanelKey] = useState(null)
  const [commentPanelOpen, setCommentPanelOpen] = useState(false)

  // Refs to track current selection for lock cleanup (avoids stale closures)
  const selectedFindingRef = useRef(selectedFinding)
  const selectedFieldRef = useRef(selectedField)
  useEffect(() => { selectedFindingRef.current = selectedFinding }, [selectedFinding])
  useEffect(() => { selectedFieldRef.current = selectedField }, [selectedField])

  // Auto-save hooks for finding field content and metadata
  const fieldAutoSave = useAutoSave(
    useCallback(({ findingId, data }) =>
      findingsApi.updateFinding(reportId, findingId, data), [reportId]),
  )
  const metadataAutoSave = useAutoSave(
    useCallback(({ findingId, data }) =>
      findingsApi.updateFinding(reportId, findingId, data), [reportId]),
  )

  // Report combined save info to parent (status + last-saved timestamp).
  useEffect(() => {
    const status = fieldAutoSave.status !== 'idle' ? fieldAutoSave.status : metadataAutoSave.status
    const lastSavedAt = Math.max(fieldAutoSave.lastSavedAt || 0, metadataAutoSave.lastSavedAt || 0) || null
    onAutoSaveStatus({ status, lastSavedAt })
  }, [fieldAutoSave.status, fieldAutoSave.lastSavedAt, metadataAutoSave.status, metadataAutoSave.lastSavedAt, onAutoSaveStatus])

  // Register flush for parent to call on tab switch
  useEffect(() => {
    flushRef.current = () => { fieldAutoSave.flush(); metadataAutoSave.flush() }
    return () => { flushRef.current = null }
  }, [flushRef, fieldAutoSave, metadataAutoSave])

  // Acquire lock for initially selected finding-field on mount
  useEffect(() => {
    if (selectedFinding && selectedField && !isReadOnly) {
      acquireLock(`finding-${selectedFinding}-${selectedField}`)
    }
    return () => {
      if (selectedFindingRef.current && selectedFieldRef.current) {
        releaseLock(`finding-${selectedFindingRef.current}-${selectedFieldRef.current}`)
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Flush pending saves before switching findings or fields (using refs to avoid setState side effects)
  const switchFinding = useCallback((findingId) => {
    fieldAutoSave.flush()
    metadataAutoSave.flush()
    setSelectedFinding(findingId)
    // If comment panel is open, switch it to the new finding
    if (commentPanelOpen && findingId) {
      setCommentPanelKey(`finding-${findingId}`)
    }
  }, [fieldAutoSave, metadataAutoSave, commentPanelOpen])

  const switchField = useCallback((fieldKey, findingId) => {
    fieldAutoSave.flush()
    const oldFinding = selectedFindingRef.current
    const oldField = selectedFieldRef.current
    const targetFinding = findingId ?? oldFinding
    // Acquire new lock FIRST to prevent icon blink on other clients
    if (targetFinding && fieldKey && !isReadOnly) {
      acquireLock(`finding-${targetFinding}-${fieldKey}`)
    }
    // Then release old lock
    if (oldFinding && oldField && (oldFinding !== targetFinding || oldField !== fieldKey)) {
      releaseLock(`finding-${oldFinding}-${oldField}`)
    }
    setSelectedField(fieldKey)
  }, [fieldAutoSave, acquireLock, releaseLock, isReadOnly])

  const toggleCommentPanel = (key) => {
    if (commentPanelKey === key && commentPanelOpen) {
      setCommentPanelOpen(false)
    } else {
      setCommentPanelKey(key)
      setCommentPanelOpen(true)
    }
  }

  const handleCommentPanelClosed = () => {
    setCommentPanelKey(null)
    setCommentPanelOpen(false)
  }

  // React to parent cycling to a finding comment
  useEffect(() => {
    const key = focusedCommentKey?.key
    if (key && key.startsWith('finding-')) {
      const findingId = key.slice('finding-'.length)
      const finding = findings.find(f => f.id === findingId)
      if (finding) {
        switchFinding(findingId)
        setCommentPanelKey(key)
        setCommentPanelOpen(true)
      }
    }
  }, [focusedCommentKey])

  const severityOrder = useMemo(() => {
    if (severityColorSettings?.length) {
      const map = {}
      for (const s of severityColorSettings) map[s.key] = s.order
      return map
    }
    return { critical: 0, high: 1, medium: 2, low: 3, info: 4 }
  }, [severityColorSettings])

  const sortFindings = (list, dir) => {
    if (!dir) return list
    return [...list].sort((a, b) => {
      // First by severity
      const sevDiff = (severityOrder[a.severity] ?? 5) - (severityOrder[b.severity] ?? 5)
      if (sevDiff !== 0) return dir === 'desc' ? sevDiff : -sevDiff
      // Then by CVSS score (higher first for desc)
      const scoreA = parseFloat(a.score) || 0
      const scoreB = parseFloat(b.score) || 0
      return dir === 'desc' ? scoreB - scoreA : scoreA - scoreB
    })
  }

  const displayFindings = sortFindings(findings, severitySortDir)

  const toggleSeveritySort = async () => {
    if (isReadOnly) return
    const newDir = severitySortDir === 'desc' ? 'asc' : 'desc'
    const sorted = sortFindings(findings, newDir)
    setFindings(sorted)
    setSeveritySortDir(newDir)

    try {
      await findingsApi.reorderFindings(reportId, sorted.map(f => f.id))
    } catch (err) {
      console.error('Failed to persist sort order:', err)
      toast.error('Failed to save sort order')
    }
  }

  const currentFinding = findings.find(f => f.id === selectedFinding)

  const handleGenerate = async (findingId, fieldKey, mode) => {
    setIsGenerating(true)
    try {
      const { content } = await aiApi.generate({
        type: 'finding-field',
        reportId,
        findingId,
        fieldKey,
        mode,
      })
      setFieldValue(findingId, fieldKey, content)
    } catch (err) {
      toast.error(err.message || 'AI generation failed')
    }
    setIsGenerating(false)
  }

  const toggleExpanded = (findingId) => {
    setExpandedFindings(prev =>
      prev.includes(findingId) ? prev.filter(f => f !== findingId) : [...prev, findingId]
    )
  }

  const getFieldsForFinding = (finding) => {
    const hiddenFields = finding.hiddenFields || []
    const visibleDefaultFields = findingFields.filter(f => !hiddenFields.includes(f.key))
    const customFields = (finding.customFields || []).map(f => ({ key: `custom_${f.name}`, label: f.name }))
    return [...visibleDefaultFields, ...customFields]
  }

  const addCustomField = (findingId, customFieldName) => {
    const finding = findings.find(f => f.id === findingId)
    const allFields = getFieldsForFinding(finding)
    const nameExists = allFields.some(f => f.label.toLowerCase() === customFieldName.toLowerCase())

    if (!customFieldName.trim()) return false
    if (nameExists) {
      toast.error('A field with this name already exists')
      return false
    }

    const customFields = finding.customFields || []
    setFindings(findings.map(f =>
      f.id === findingId
        ? { ...f, customFields: [...customFields, { name: customFieldName.trim(), value: '' }] }
        : f
    ))
    setAddingFieldTo(null)
    setNewFieldName('')
    switchField(`custom_${customFieldName.trim()}`, findingId)
    return true
  }

  const getFieldValue = (finding, fieldKey) => {
    if (fieldKey.startsWith('custom_')) {
      const customFieldName = fieldKey.replace('custom_', '')
      const customField = (finding.customFields || []).find(f => f.name === customFieldName)
      return customField?.value || ''
    }
    return finding[fieldKey] || ''
  }

  const setFieldValue = (findingId, fieldKey, value) => {
    if (fieldKey.startsWith('custom_')) {
      const customFieldName = fieldKey.replace('custom_', '')
      const finding = findings.find(f => f.id === findingId)
      const updatedCustomFields = (finding?.customFields || []).map(cf =>
        cf.name === customFieldName ? { ...cf, value } : cf
      )
      setFindings(findings.map(f => {
        if (f.id !== findingId) return f
        return { ...f, customFields: updatedCustomFields }
      }))
      if (!isReadOnly) fieldAutoSave.save({ findingId, data: { customFields: updatedCustomFields } })
    } else {
      updateFindingLocal(findingId, fieldKey, value)
      if (!isReadOnly) fieldAutoSave.save({ findingId, data: { [fieldKey]: value } })
    }
  }

  const deleteField = (findingId, fieldKey) => {
    const finding = findings.find(f => f.id === findingId)

    if (fieldKey.startsWith('custom_')) {
      const customFieldName = fieldKey.replace('custom_', '')
      setFindings(findings.map(f => {
        if (f.id !== findingId) return f
        const customFields = (f.customFields || []).filter(cf => cf.name !== customFieldName)
        return { ...f, customFields }
      }))
    } else {
      setFindings(findings.map(f => {
        if (f.id !== findingId) return f
        const hiddenFields = [...(f.hiddenFields || []), fieldKey]
        return { ...f, hiddenFields }
      }))
    }

    const remainingFields = getFieldsForFinding(finding).filter(f => f.key !== fieldKey)
    // Release lock on deleted field, switch to first remaining
    releaseLock(`finding-${findingId}-${fieldKey}`)
    const nextField = remainingFields[0]?.key || null
    if (nextField && !isReadOnly) acquireLock(`finding-${findingId}-${nextField}`)
    setSelectedField(nextField)
  }

  const addFindings = async (newFindings) => {
    // POST each finding to the API and use the returned data with real IDs
    const created = []
    for (const f of newFindings) {
      try {
        const data = {
          title: f.title || 'Untitled Finding',
          severity: f.severity || 'info',
          score: f.score || null,
          cvssVector: f.cvssVector || null,
          customFields: f.customFields || [],
          hiddenFields: f.hiddenFields || [],
        }
        for (const ff of findingFields) {
          data[ff.key] = f[ff.key] || ''
        }
        const result = await findingsApi.createFinding(reportId, data)
        created.push(result)
      } catch (err) {
        console.error('Failed to create finding:', err)
        toast.error(err.message || 'Failed to create finding')
      }
    }

    if (created.length > 0) {
      setFindings(prev => [...prev, ...created])
      // Release old lock, acquire lock on new finding's first field
      const oldFinding = selectedFindingRef.current
      const oldField = selectedFieldRef.current
      if (oldFinding && oldField) releaseLock(`finding-${oldFinding}-${oldField}`)
      setSelectedFinding(created[0].id)
      setSelectedField(firstFieldKey)
      if (firstFieldKey && !isReadOnly) acquireLock(`finding-${created[0].id}-${firstFieldKey}`)
      setExpandedFindings(prev => [...prev, ...created.map(f => f.id)])
    }
  }

  const metadataKeys = ['title', 'severity', 'score', 'cvssVector']
  const updateFindingLocal = (findingId, key, value) => {
    setFindings(findings.map(f => f.id === findingId ? { ...f, [key]: value } : f))
    if (!isReadOnly && metadataKeys.includes(key)) {
      metadataAutoSave.save({ findingId, data: { [key]: value } })
    }
  }

  const deleteFinding = async (findingId) => {
    try {
      await findingsApi.deleteFinding(reportId, findingId)
      const newFindings = findings.filter(f => f.id !== findingId)
      setFindings(newFindings)
      if (selectedFinding === findingId) {
        // Release lock on deleted finding's field
        const oldField = selectedFieldRef.current
        if (oldField) releaseLock(`finding-${findingId}-${oldField}`)
        if (newFindings.length > 0) {
          setSelectedFinding(newFindings[0].id)
          setSelectedField(firstFieldKey)
          if (firstFieldKey && !isReadOnly) acquireLock(`finding-${newFindings[0].id}-${firstFieldKey}`)
        } else {
          setSelectedFinding(null)
          setSelectedField(null)
        }
      }
    } catch (err) {
      console.error('Failed to delete finding:', err)
      toast.error(err.message || 'Failed to delete finding')
    }
  }

  const handleDragStart = (e, index) => {
    isDragging.current = true
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = 'move'
    setTimeout(() => { e.target.style.opacity = '0.5' }, 0)
  }

  const handleDragOver = (e, index) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const rect = e.currentTarget.getBoundingClientRect()
    const midpoint = rect.top + rect.height / 2
    const insertBefore = e.clientY < midpoint
    const newDropIndex = insertBefore ? index : index + 1
    if (newDropIndex !== dragOverIndex && draggedIndex !== null) {
      setDragOverIndex(newDropIndex)
    }
  }

  const handleDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragOverIndex(null)
    }
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    if (draggedIndex === null || dragOverIndex === null) return
    let targetIndex = dragOverIndex
    if (draggedIndex < targetIndex) targetIndex -= 1
    if (draggedIndex !== targetIndex) {
      const newFindings = [...findings]
      const [draggedFinding] = newFindings.splice(draggedIndex, 1)
      newFindings.splice(targetIndex, 0, draggedFinding)
      setFindings(newFindings)
      setSeveritySortDir(null) // Clear sort - user chose manual order

      // Persist reorder
      try {
        await findingsApi.reorderFindings(reportId, newFindings.map(f => f.id))
      } catch (err) {
        console.error('Failed to reorder findings:', err)
        toast.error('Failed to reorder findings')
      }
    }
    isDragging.current = false
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  const handleDragEnd = (e) => {
    e.target.style.opacity = '1'
    isDragging.current = false
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  return (
    <div className="flex gap-4 min-h-[500px]">
      {/* Left Sidebar */}
      <div className={`flex-shrink-0 transition-all duration-300 ease-out ${sidebarCollapsed ? 'w-10' : 'w-80'}`}>
        {sidebarCollapsed ? (
          <button
            onClick={() => setSidebarCollapsed(false)}
            className="w-10 h-10 flex items-center justify-center bg-surface border border-border rounded-xl text-text-muted hover:text-lavender hover:border-lavender/50 hover:scale-110 transition-all duration-200"
            title="Show findings"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        ) : (
          <div className="bg-surface border border-border rounded-xl animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
            {/* Sidebar Header */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between min-h-[52px]">
              <h3 className="text-sm font-medium text-text">Findings</h3>
              <div className="flex items-center gap-1">
                <button
                  onClick={toggleSeveritySort}
                  className={`p-1 rounded transition-all duration-200 hover:scale-110 ${severitySortDir ? 'text-lavender bg-lavender/10' : 'text-text-muted hover:text-lavender'}`}
                  title={severitySortDir === 'desc' ? 'Sorted: Critical first' : severitySortDir === 'asc' ? 'Sorted: Info first' : 'Sort by severity'}
                >
                  <svg className={`w-4 h-4 transition-transform ${severitySortDir === 'asc' ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
                  </svg>
                </button>
                <button
                  onClick={() => setSidebarCollapsed(true)}
                  className="p-1 text-text-muted hover:text-lavender hover:scale-110 transition-all duration-200"
                  title="Hide findings"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                  </svg>
                </button>
              </div>
            </div>
            {/* Findings List */}
            <div
              className="p-2 max-h-[400px] overflow-y-auto"
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {displayFindings.map((finding, index) => {
                const isExpanded = expandedFindings.includes(finding.id)
                return (
                  <div key={finding.id}>
                    {dragOverIndex === index && draggedIndex !== index && (
                      <div className="h-0.5 bg-lavender rounded-full mx-2 my-1" />
                    )}
                    {/* Finding Header */}
                    <div
                      draggable={!isReadOnly}
                      onDragStart={(e) => !isReadOnly && handleDragStart(e, index)}
                      onDragOver={(e) => !isReadOnly && handleDragOver(e, index)}
                      onDragEnd={!isReadOnly ? handleDragEnd : undefined}
                      onClick={() => {
                        if (isDragging.current) return
                        const isCurrentlyExpanded = expandedFindings.includes(finding.id)
                        if (!isCurrentlyExpanded) {
                          switchFinding(finding.id)
                          switchField(firstFieldKey, finding.id)
                        }
                        toggleExpanded(finding.id)
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                        selectedFinding === finding.id && !selectedField
                          ? 'bg-lavender/10 text-lavender'
                          : 'text-text hover:bg-hover'
                      } ${draggedIndex === index ? 'opacity-40 scale-95' : ''}`}
                    >
                      <button
                        onClick={(e) => { e.stopPropagation(); toggleExpanded(finding.id) }}
                        className="text-text-muted hover:text-text"
                      >
                        <svg className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                        </svg>
                      </button>
                      <span
                        className="text-[10px] font-medium px-1.5 py-0.5 rounded border capitalize"
                        style={{
                          backgroundColor: `${sevColorMap[finding.severity] || '#6B7280'}1A`,
                          color: sevColorMap[finding.severity] || '#6B7280',
                          borderColor: `${sevColorMap[finding.severity] || '#6B7280'}4D`,
                        }}
                      >
                        {finding.severity.charAt(0).toUpperCase()}
                      </span>
                      <span
                        className="flex-1 text-sm font-medium truncate"
                      >
                        {finding.title || 'Untitled'}
                      </span>
                      {/* Unresolved comment indicator */}
                      {(comments[`finding-${finding.id}`] || []).some(c => !c.resolved) && (
                        <svg className="w-3.5 h-3.5 text-lavender flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                        </svg>
                      )}
                      {/* Lock indicators — each user editing a field in this finding */}
                      {(() => {
                        const fields = getFieldsForFinding(finding)
                        const lockers = []
                        const seen = new Set()
                        for (const f of fields) {
                          const locker = isLockedByOther(`finding-${finding.id}-${f.key}`)
                          if (locker && !seen.has(locker.id)) {
                            seen.add(locker.id)
                            lockers.push(locker)
                          }
                        }
                        return lockers.length > 0 ? (
                          <div className="flex items-center -space-x-1.5 flex-shrink-0">
                            {lockers.map(locker => (
                              <Tooltip key={locker.id} text={`${locker.name} is editing`}>
                                <span className="w-5 h-5 rounded-full bg-warning/15 text-warning text-[9px] font-bold flex items-center justify-center border border-surface">
                                  {locker.name.charAt(0)}
                                </span>
                              </Tooltip>
                            ))}
                          </div>
                        ) : null
                      })()}
                    </div>
                    {/* Field Children */}
                    {isExpanded && (
                      <div className="ml-6 border-l border-border">
                        {getFieldsForFinding(finding).map(({ key, label }) => {
                          const fieldLock = isLockedByOther(`finding-${finding.id}-${key}`)
                          return (
                          <div
                            key={key}
                            onClick={() => { switchFinding(finding.id); switchField(key, finding.id) }}
                            title={label}
                            className={`flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer transition-colors min-w-0 ${
                              selectedFinding === finding.id && selectedField === key
                                ? 'text-lavender bg-lavender/10 rounded-r-lg'
                                : 'text-text-muted hover:text-text'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-50 flex-shrink-0" />
                            <span className="truncate flex-1 min-w-0">{label}</span>
                            {fieldLock && <span className="text-[10px] text-warning truncate max-w-[60px] flex-shrink-0">{fieldLock.name}</span>}
                            {!fieldLock && getFieldValue(finding, key) && <span className="w-1.5 h-1.5 rounded-full bg-lavender flex-shrink-0" />}
                          </div>
                          )
                        })}
                        {/* Add Field */}
                        {isReadOnly ? null : addingFieldTo === finding.id ? (
                          <div className="flex items-center gap-1 px-3 py-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-text-muted opacity-50" />
                            <input
                              type="text"
                              value={newFieldName}
                              onChange={(e) => setNewFieldName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && newFieldName.trim()) {
                                  addCustomField(finding.id, newFieldName)
                                }
                                if (e.key === 'Escape') {
                                  setAddingFieldTo(null)
                                  setNewFieldName('')
                                }
                              }}
                              placeholder="Field name..."
                              className="flex-1 text-sm bg-transparent border-b border-border text-text placeholder:text-text-muted outline-none focus:border-lavender py-0.5"
                              autoFocus
                            />
                            <button
                              onClick={() => addCustomField(finding.id, newFieldName)}
                              className="text-lavender hover:text-lavender-light p-0.5"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                            </button>
                            <button
                              onClick={() => { setAddingFieldTo(null); setNewFieldName('') }}
                              className="text-text-muted hover:text-text p-0.5"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        ) : (
                          <div
                            onClick={() => setAddingFieldTo(finding.id)}
                            className="flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer text-text-muted hover:text-lavender transition-colors"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                            </svg>
                            <span>Add field</span>
                          </div>
                        )}
                      </div>
                    )}
                    {index === findings.length - 1 && dragOverIndex === findings.length && (
                      <div className="h-0.5 bg-lavender rounded-full mx-2 my-1" />
                    )}
                  </div>
                )
              })}
            </div>

            {/* Add Finding Button */}
            {!isReadOnly && (
              <div className="p-2 border-t border-border">
                <button
                  onClick={() => setTemplateModalOpen(true)}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Add Finding
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Editor Area */}
      <div className="flex-1 bg-surface border border-border rounded-xl overflow-hidden">
        {currentFinding ? (() => {
          const currentFieldLock = selectedField ? isLockedByOther(`finding-${currentFinding.id}-${selectedField}`) : null
          return (
          <div className="h-full flex flex-col">
            {/* Lock Warning Banner */}
            {currentFieldLock && (
              <div className="px-4 py-2 bg-warning/10 text-warning text-sm flex items-center gap-2">
                <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                {currentFieldLock.name} is editing this field
              </div>
            )}
            {/* Editor Header */}
            <div className="px-4 py-3 border-b border-border flex items-center justify-between min-h-[52px]">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {/* Severity Dropdown */}
                <div className="relative">
                  <button
                    onClick={() => !isReadOnly && setSeverityDropdownOpen(!severityDropdownOpen)}
                    disabled={isReadOnly}
                    className={`text-xs font-medium px-2 py-1 rounded border flex-shrink-0 flex items-center gap-1 ${isReadOnly ? 'cursor-default' : 'cursor-pointer'}`}
                    style={{
                      backgroundColor: `${sevColorMap[currentFinding.severity] || '#6B7280'}1A`,
                      color: sevColorMap[currentFinding.severity] || '#6B7280',
                      borderColor: `${sevColorMap[currentFinding.severity] || '#6B7280'}4D`,
                    }}
                  >
                    {currentFinding.severity.charAt(0).toUpperCase() + currentFinding.severity.slice(1)}
                    <svg className={`w-3 h-3 transition-transform ${severityDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {severityDropdownOpen && (
                    <>
                      <Backdrop onClick={() => setSeverityDropdownOpen(false)} />
                      <div className="absolute left-0 top-full mt-1 w-32 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                        {(severityColorSettings?.length ? severityColorSettings : Object.keys(defaultSeverityColorMap).map(k => ({ key: k }))).map((sev) => (
                          <button
                            key={sev.key}
                            onClick={() => {
                              updateFindingLocal(currentFinding.id, 'severity', sev.key)
                              setSeverityDropdownOpen(false)
                            }}
                            className={`w-full px-3 py-2 text-xs font-medium text-left transition-colors flex items-center justify-between ${currentFinding.severity !== sev.key ? 'text-text hover:bg-hover' : ''}`}
                            style={currentFinding.severity === sev.key ? {
                              backgroundColor: `${sevColorMap[sev.key] || '#6B7280'}1A`,
                              color: sevColorMap[sev.key] || '#6B7280',
                            } : undefined}
                          >
                            {sev.label || sev.key.charAt(0).toUpperCase() + sev.key.slice(1)}
                            {currentFinding.severity === sev.key && (
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
                <input
                  type="text"
                  value={currentFinding.title}
                  onChange={(e) => updateFindingLocal(currentFinding.id, 'title', e.target.value)}
                  readOnly={isReadOnly || !!isLockedByOther(`finding-${currentFinding.id}-title`)}
                  onFocus={() => { if (!isReadOnly) acquireLock(`finding-${currentFinding.id}-title`) }}
                  onBlur={() => { if (!isReadOnly) releaseLock(`finding-${currentFinding.id}-title`) }}
                  className="text-sm font-medium text-text bg-transparent border-0 outline-none focus:ring-0 flex-1 min-w-0"
                  placeholder="Finding title..."
                />
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const key = `finding-${currentFinding.id}`
                  const count = (comments[key] || []).filter(c => !c.resolved).length
                  return (
                    <CommentBadge
                      count={count}
                      isOpen={commentPanelKey === key}
                      onClick={() => toggleCommentPanel(key)}
                    />
                  )
                })()}
                <button
                  onClick={() => !isReadOnly && setCvssModalOpen(true)}
                  disabled={isReadOnly}
                  className={`text-xs font-mono bg-transparent border border-border rounded px-1.5 py-1 transition-colors flex-shrink-0 text-center ${isReadOnly ? 'cursor-default' : 'hover:border-lavender hover:bg-lavender/10'} ${currentFinding.score ? 'w-12 text-lavender' : 'text-text-muted'}`}
                  title={isReadOnly ? '' : 'Open CVSS Calculator'}
                >
                  {currentFinding.score || 'CVSS'}
                </button>
                {!isReadOnly && <div className="relative">
                <button
                  onClick={() => setMenuOpen(!menuOpen)}
                  className="p-1.5 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <circle cx="5" cy="12" r="2" />
                    <circle cx="12" cy="12" r="2" />
                    <circle cx="19" cy="12" r="2" />
                  </svg>
                </button>

                {menuOpen && (
                  <>
                    <Backdrop onClick={() => setMenuOpen(false)} />
                    <div className="absolute right-0 top-full mt-1 w-52 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                      <div className="py-1">
                        {selectedField && (
                          <button
                            onClick={() => {
                              const key = selectedField.startsWith('custom_')
                                ? toSnakeCase(selectedField.replace('custom_', ''))
                                : selectedField
                              copyToClipboard(`{{#findings}}{{${key}}}{{/findings}}`, toast)
                              setMenuOpen(false)
                            }}
                            className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                            </svg>
                            Copy template syntax
                          </button>
                        )}
                        {selectedField && (
                          <button
                            onClick={() => {
                              setDeleteFieldModal({ findingId: currentFinding.id, fieldKey: selectedField })
                              setMenuOpen(false)
                            }}
                            className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                            Delete field
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setDuplicateModal(currentFinding)
                            setMenuOpen(false)
                          }}
                          className="w-full px-4 py-2.5 text-sm text-left text-text hover:bg-hover transition-colors flex items-center gap-3"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                          Duplicate to report...
                        </button>
                        <button
                          onClick={() => {
                            setDeleteModal(currentFinding)
                            setMenuOpen(false)
                          }}
                          className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                          Delete finding
                        </button>
                      </div>
                    </div>
                  </>
                )}
                </div>}
              </div>
            </div>

            {/* Editor Content */}
            <div className="flex-1 flex flex-col min-h-0">
              {selectedField && (() => {
                const fieldLabel = getFieldsForFinding(currentFinding).find(f => f.key === selectedField)?.label
                  || (selectedField.startsWith('custom_') ? selectedField.replace('custom_', '') : selectedField.charAt(0).toUpperCase() + selectedField.slice(1))
                return (
                <RichTextEditor
                  key={`${currentFinding.id}-${selectedField}`}
                  content={getFieldValue(currentFinding, selectedField)}
                  onChange={(content) => setFieldValue(currentFinding.id, selectedField, content)}
                  placeholder={`Enter ${fieldLabel}...`}
                  onGenerate={!isReadOnly && aiEnabled ? (mode) => handleGenerate(currentFinding.id, selectedField, mode) : undefined}
                  isGenerating={isGenerating}
                  label={fieldLabel}
                  editable={!isReadOnly && !currentFieldLock}
                  reportId={reportId}
                  onImageUploaded={(html) => {
                    if (html) findingsApi.updateFinding(reportId, currentFinding.id, { [selectedField]: html }).catch(() => {})
                  }}
                />
                )
              })()}
            </div>
          </div>
          )
        })() : (
          <div className="h-full flex flex-col items-center justify-center text-text-muted">
            <p className="mb-4">No findings yet</p>
            {!isReadOnly && (
              <button
                onClick={() => setTemplateModalOpen(true)}
                className="text-sm text-lavender hover:underline"
              >
                Add your first finding
              </button>
            )}
          </div>
        )}
      </div>

      {/* Comment panel */}
      {commentPanelKey && (
        <CommentPanel
          itemKey={commentPanelKey}
          open={commentPanelOpen}
          comments={comments}
          onAddComment={onAddComment}
          onToggleResolve={onToggleResolve}
          onDeleteComment={onDeleteComment}
          currentUserId={currentUserId}
          onRequestClose={() => setCommentPanelOpen(false)}
          onClosed={handleCommentPanelClosed}
          isReadOnly={isReadOnly}
        />
      )}

      {/* Delete Finding Modal */}
      <ConfirmModal
        isOpen={!!deleteModal}
        onClose={() => setDeleteModal(null)}
        onConfirm={() => { deleteFinding(deleteModal.id); setDeleteModal(null) }}
        title="Delete Finding"
        message={`Are you sure you want to delete "${deleteModal?.title || 'this finding'}"?`}
        confirmLabel="Delete"
        danger
      />

      {/* Delete Field Modal */}
      <ConfirmModal
        isOpen={!!deleteFieldModal}
        onClose={() => setDeleteFieldModal(null)}
        onConfirm={() => {
          deleteField(deleteFieldModal.findingId, deleteFieldModal.fieldKey)
          setDeleteFieldModal(null)
        }}
        title="Delete Field"
        message={`Are you sure you want to delete the "${deleteFieldModal?.fieldKey?.startsWith('custom_') ? deleteFieldModal.fieldKey.replace('custom_', '') : deleteFieldModal?.fieldKey?.charAt(0).toUpperCase() + deleteFieldModal?.fieldKey?.slice(1)}" field?`}
        confirmLabel="Delete"
        danger
      />

      {/* CVSS Calculator Modal */}
      <CVSSCalculatorModal
        isOpen={cvssModalOpen}
        onClose={() => setCvssModalOpen(false)}
        currentVector={currentFinding?.cvssVector || ''}
        onSave={({ vector, score }) => {
          if (currentFinding) {
            setFindings(findings.map(f =>
              f.id === currentFinding.id
                ? { ...f, score, cvssVector: vector }
                : f
            ))
            if (!isReadOnly) metadataAutoSave.save({ findingId: currentFinding.id, data: { score, cvssVector: vector } })
          }
        }}
      />

      {/* Finding Template Modal */}
      <FindingTemplateModal
        isOpen={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        onAdd={addFindings}
        findingFields={findingFields}
      />

      {/* Duplicate Finding Modal */}
      <DuplicateFindingModal
        isOpen={!!duplicateModal}
        onClose={() => setDuplicateModal(null)}
        reportId={reportId}
        itemTitle={duplicateModal?.title}
        label="finding"
        onDuplicate={(targetReportId) => findingsApi.duplicateFinding(reportId, duplicateModal.id, targetReportId)}
      />
    </div>
  )
}

export default ReportEditor
