import { useState, useEffect, useCallback, useRef } from 'react'
import Layout from '../components/Layout'
import ConfirmModal from '../components/ui/ConfirmModal'
import { getSettings, updateSettings } from '../services/settings'
import { changePassword, updateProfile } from '../services/auth'
import { generateMcpToken, revokeMcpToken } from '../services/profile'
import { getClients, renameClient, deleteClient } from '../services/reports'
import { useAuth } from '../context/AuthContext'
import { useDebounce } from '../hooks/useDebounce'
import { useToast } from '../components/ui/Toast'
import { usePermissions } from '../hooks/usePermissions'
import RichTextEditor from '../components/RichTextEditor'
import { fetchModels } from '../services/ai'

const DEFAULT_SYSTEM_PROMPT = `You are a senior penetration testing report writer with extensive experience in cybersecurity assessments. You write clear, professional, and technically accurate content for penetration testing reports.

Your writing style:
- Professional and objective tone
- Technically precise but accessible to both technical and non-technical readers
- Uses specific details and avoids vague generalizations
- Follows industry standards (OWASP, NIST, PTES)`

function Backdrop({ onClick }) {
  return <div className="fixed inset-0 z-40" onClick={onClick} />
}

function Settings() {
  const { user, updateUser } = useAuth()
  const toast = useToast()
  const { canEditDefaultSettings } = usePermissions()
  const [activeSection, setActiveSection] = useState('account')
  const [findingFields, setFindingFields] = useState([])
  const [defaultSections, setDefaultSections] = useState([])
  const [defaultMetadataFields, setDefaultMetadataFields] = useState([])
  const [reportStatuses, setReportStatuses] = useState([])
  const [severityColors, setSeverityColors] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleteModal, setDeleteModal] = useState(null)
  // Client management (Clients section). Each row: { _id, name, original, _new }
  const [clients, setClients] = useState([])
  const [clientsLoading, setClientsLoading] = useState(false)
  const [newClientId, setNewClientId] = useState(null)
  const [newFieldKey, setNewFieldKey] = useState(null)
  const [newSectionId, setNewSectionId] = useState(null)
  const [newMetaId, setNewMetaId] = useState(null)
  const [newStatusKey, setNewStatusKey] = useState(null)
  const [colorDropdownKey, setColorDropdownKey] = useState(null)
  const [sevColorDropdownKey, setSevColorDropdownKey] = useState(null)
  const [metaTypeDropdown, setMetaTypeDropdown] = useState(null)
  const [menuOpenKey, setMenuOpenKey] = useState(null)
  const [expandedDefault, setExpandedDefault] = useState(null)
  const [aiConfig, setAiConfig] = useState({
    provider: 'off',
    ollamaUrl: 'http://host.docker.internal:11434',
    ollamaModel: 'qwen3',
    openaiKey: '',
    openaiModel: 'gpt-4o',
    anthropicKey: '',
    anthropicModel: 'claude-sonnet-4-5-20250929',
    geminiKey: '',
    geminiModel: 'gemini-2.0-flash',
    systemPrompt: '',
  })
  const [availableModels, setAvailableModels] = useState([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState(null)
  // Ollama model download (pull) state
  const [pulling, setPulling] = useState(false)
  const [pullStatus, setPullStatus] = useState('')
  const [pullPercent, setPullPercent] = useState(0)
  const [pullError, setPullError] = useState(null)
  const [customModel, setCustomModel] = useState('')
  const pullAbortRef = useRef(null)
  const fieldsRef = useRef(findingFields)
  fieldsRef.current = findingFields

  // Account state
  const [profileName, setProfileName] = useState(user?.name || '')
  const [profileSaving, setProfileSaving] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const handleSaveProfile = async () => {
    if (!profileName.trim()) return
    setProfileSaving(true)
    try {
      const [updated] = await Promise.all([
        updateProfile({ name: profileName.trim() }),
        new Promise(r => setTimeout(r, 400)),
      ])
      updateUser(updated)
      toast.success('Profile updated')
    } catch (err) {
      console.error('Failed to update profile:', err)
      toast.error(err.message || 'Failed to update profile')
    } finally {
      setProfileSaving(false)
    }
  }

  const handleChangePassword = async () => {
    setPasswordError('')
    setPasswordSaving(true)
    try {
      await Promise.all([
        changePassword(currentPassword, newPassword),
        new Promise(r => setTimeout(r, 400)),
      ])
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      toast.success('Password updated')
    } catch (err) {
      setPasswordError(err.message || 'Failed to change password')
    } finally {
      setPasswordSaving(false)
    }
  }

  const sidebarSections = [
    { id: 'account', label: 'Account', icon: UserIcon },
    { id: 'clients', label: 'Clients', icon: ClientsIcon },
    { id: 'defaults', label: 'Defaults', icon: DefaultsIcon },
    { id: 'ai', label: 'AI', icon: AIIcon },
  ]

  // A row with no name/label is a draft — keep it in the UI but exclude it
  // from the save so it can't make the whole list invalid and block edits.
  const named = (arr) => arr.filter(x => (x.label ?? x.name ?? '').toString().trim())

  const saveFields = useCallback(async (fields) => {
    try {
      const ordered = named(fields).map((f, i) => ({ ...f, order: i }))
      await updateSettings({ findingFields: ordered })
      toast.success('Settings saved')
    } catch (err) {
      console.error('Failed to save settings:', err)
      toast.error('Failed to save settings')
    }
  }, [])

  const saveSections = useCallback(async (sections) => {
    try {
      const ordered = named(sections).map((s, i) => ({ ...s, order: i }))
      await updateSettings({ defaultSections: ordered })
      toast.success('Settings saved')
    } catch (err) {
      console.error('Failed to save settings:', err)
      toast.error('Failed to save settings')
    }
  }, [])

  const saveMetaFields = useCallback(async (fields) => {
    try {
      const ordered = named(fields).map((f, i) => ({ ...f, order: i }))
      await updateSettings({ defaultMetadataFields: ordered })
      toast.success('Settings saved')
    } catch (err) {
      console.error('Failed to save settings:', err)
      toast.error('Failed to save settings')
    }
  }, [])

  const saveStatuses = useCallback(async (statuses) => {
    try {
      const ordered = named(statuses).map((s, i) => ({ ...s, order: i }))
      await updateSettings({ reportStatuses: ordered })
      toast.success('Settings saved')
    } catch (err) {
      console.error('Failed to save settings:', err)
      toast.error('Failed to save settings')
    }
  }, [])

  const [debouncedSaveFields] = useDebounce(saveFields, 800)
  const [debouncedSaveSections] = useDebounce(saveSections, 800)
  const [debouncedSaveMetaFields] = useDebounce(saveMetaFields, 800)
  const saveSeverityColors = useCallback(async (colors) => {

    try {
      const ordered = colors.map((c, i) => ({ ...c, order: i }))
      await updateSettings({ severityColors: ordered })

      toast.success('Settings saved')
    } catch (err) {
      console.error('Failed to save settings:', err)
      toast.error('Failed to save settings')

    }
  }, [])

  const [debouncedSaveStatuses] = useDebounce(saveStatuses, 800)
  const [debouncedSaveSeverityColors] = useDebounce(saveSeverityColors, 800)

  const saveAiConfig = useCallback(async (config) => {
    try {
      await updateSettings({ aiConfig: config })
      toast.success('Settings saved')
    } catch (err) {
      console.error('Failed to save AI settings:', err)
      toast.error('Failed to save settings')
    }
  }, [])

  const [debouncedSaveAiConfig] = useDebounce(saveAiConfig, 800)

  const updateAiField = (field, value) => {
    const updated = { ...aiConfig, [field]: value }
    setAiConfig(updated)
    debouncedSaveAiConfig(updated)
  }

  const loadModels = useCallback(async () => {
    setModelsLoading(true)
    setModelsError(null)
    try {
      const data = await fetchModels()
      setAvailableModels(data.models || [])
    } catch (err) {
      setModelsError(err.message || 'Failed to fetch models')
      setAvailableModels([])
    } finally {
      setModelsLoading(false)
    }
  }, [])

  // Download (pull) an Ollama model, streaming progress from the backend.
  const pullOllamaModel = async (model) => {
    const name = (model || '').trim()
    if (!name || pulling) return
    const controller = new AbortController()
    pullAbortRef.current = controller
    setPulling(true); setPullError(null); setPullStatus('Starting…'); setPullPercent(0)
    try {
      const res = await fetch('/api/ai/ollama/pull', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: name }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `Download failed (${res.status})`)
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      let sawError = null
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() // keep the trailing partial line
        for (const line of lines) {
          if (!line.trim()) continue
          let obj
          try { obj = JSON.parse(line) } catch { continue }
          if (obj.error) { sawError = obj.error; continue }
          if (obj.status) setPullStatus(obj.status)
          if (obj.total && obj.completed != null) setPullPercent(Math.round((obj.completed / obj.total) * 100))
        }
      }
      // Ollama reports failures mid-stream (e.g. unknown model) without a non-200.
      if (sawError) throw new Error(sawError)
      toast.success(`Downloaded ${name}`)
      setCustomModel('')
      const updated = { ...aiConfig, ollamaModel: name }
      setAiConfig(updated)
      saveAiConfig(updated)
      loadModels()
    } catch (err) {
      // Cancel / page-away aborts the fetch — not an error to surface.
      if (err.name !== 'AbortError') setPullError(err.message || 'Download failed')
    } finally {
      pullAbortRef.current = null
      setPulling(false); setPullStatus(''); setPullPercent(0)
    }
  }

  const cancelPull = () => pullAbortRef.current?.abort()

  // Stop an in-flight pull if the user leaves Settings (unmount).
  useEffect(() => () => pullAbortRef.current?.abort(), [])

  const handleProviderChange = (provider) => {
    const updated = { ...aiConfig, provider }
    setAiConfig(updated)
    debouncedSaveAiConfig(updated)
    setAvailableModels([])
    setModelsError(null)
    // Fetch models after save completes (nothing to fetch when AI is off)
    if (provider !== 'off') setTimeout(() => loadModels(), 900)
  }

  // Remembers a focused key field's masked value so it can be restored if the
  // user clicks in and out without typing \u2014 clicking never loses the key.
  const maskedKeyRef = useRef({})

  const handleKeyFocus = (field) => {
    const v = aiConfig[field]
    if (v && v.startsWith('\u2022\u2022\u2022\u2022')) {
      maskedKeyRef.current[field] = v
      setAiConfig(prev => ({ ...prev, [field]: '' }))
    }
  }

  const handleKeySave = (field, value) => {
    if (value && !value.startsWith('\u2022\u2022\u2022\u2022')) {
      // A real new key was typed \u2014 save it.
      const updated = { ...aiConfig, [field]: value }
      saveAiConfig(updated)
      setTimeout(() => loadModels(), 500)
    } else if (!value && maskedKeyRef.current[field]) {
      // Left empty without typing \u2014 restore the masked display (no change).
      setAiConfig(prev => ({ ...prev, [field]: maskedKeyRef.current[field] }))
    }
  }

  // The only way to delete a key \u2014 empty values never clear it (backend honors
  // removeAiKeys), so an accidental blank field can't wipe a saved key.
  const removeKey = (field) => {
    const updated = { ...aiConfig, [field]: '' }
    setAiConfig(updated)
    delete maskedKeyRef.current[field]
    updateSettings({ aiConfig: updated, removeAiKeys: [field] })
      .then(() => { toast.success('Key removed'); loadModels() })
      .catch(() => toast.error('Failed to remove key'))
  }

  useEffect(() => {
    getSettings()
      .then(settings => {
        setFindingFields(settings.findingFields || [])
        setDefaultSections(settings.defaultSections || [])
        setDefaultMetadataFields(settings.defaultMetadataFields || [])
        setReportStatuses(settings.reportStatuses || [])
        setSeverityColors(settings.severityColors || [])
        if (settings.aiConfig) setAiConfig(prev => ({ ...prev, ...settings.aiConfig }))
      })
      .catch(err => console.error('Failed to load settings:', err))
      .finally(() => setLoading(false))
  }, [])

  // Load models on initial settings load and when active section changes to AI
  useEffect(() => {
    if (!loading && activeSection === 'ai') {
      loadModels()
    }
  }, [loading, activeSection, loadModels])

  // --- Clients ---
  // GET /clients already returns the union of the saved roster and any names
  // used on reports, sorted — exactly the list we want to manage.
  const loadClients = useCallback(async () => {
    setClientsLoading(true)
    try {
      const names = await getClients()
      setClients(names.map(n => ({ _id: n, name: n, original: n })))
    } catch (err) {
      console.error('Failed to load clients:', err)
      toast.error('Failed to load clients')
    } finally {
      setClientsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    if (!loading && activeSection === 'clients') loadClients()
  }, [loading, activeSection, loadClients])

  // Persist the roster = the current set of (non-empty, de-duped) client names.
  const persistRoster = (list) =>
    updateSettings({ clients: [...new Set(list.map(c => c.name.trim()).filter(Boolean))] })

  const addClient = () => {
    const _id = `client_${Date.now()}`
    setClients(prev => [...prev, { _id, name: '', original: null, _new: true }])
    setNewClientId(_id)
    setTimeout(() => setNewClientId(null), 300)
  }

  const updateClientName = (id, name) =>
    setClients(prev => prev.map(c => (c._id === id ? { ...c, name } : c)))

  const commitClient = async (id) => {
    const c = clients.find(x => x._id === id)
    if (!c) return
    const name = c.name.trim()
    const dup = clients.some(x => x._id !== id && x.name.trim().toLowerCase() === name.toLowerCase())

    if (c._new) {
      if (!name) { setClients(prev => prev.filter(x => x._id !== id)); return } // drop empty new row
      if (dup) { toast.error('A client with this name already exists'); setClients(prev => prev.filter(x => x._id !== id)); return }
      const updated = clients.map(x => (x._id === id ? { ...x, name, original: name, _new: false } : x))
      setClients(updated)
      try { await persistRoster(updated); toast.success(`Added "${name}"`) }
      catch (err) { toast.error(err.message || 'Failed to add client'); loadClients() }
      return
    }

    // Existing row → rename
    if (!name) { setClients(prev => prev.map(x => (x._id === id ? { ...x, name: x.original } : x))); return }
    if (name === c.original) return
    try {
      await renameClient(c.original, name)
      const updated = clients.map(x => (x._id === id ? { ...x, name } : x))
      await persistRoster(updated)
      toast.success(dup ? `Merged into "${name}"` : `Renamed to "${name}"`)
      loadClients() // reconcile merges + counts
    } catch (err) {
      console.error('Failed to rename client:', err)
      toast.error(err.message || 'Failed to rename client')
      loadClients()
    }
  }

  const handleDeleteClient = async (name) => {
    try {
      await deleteClient(name)
      await persistRoster(clients.filter(c => c.name !== name))
      loadClients()
      toast.success(`Removed "${name}"`)
    } catch (err) {
      console.error('Failed to delete client:', err)
      toast.error(err.message || 'Failed to delete client')
    }
  }

  // --- Finding Fields ---
  const addField = () => {
    const key = `field_${Date.now()}`
    const updated = [...findingFields, { key, label: '', order: findingFields.length }]
    setFindingFields(updated)
    setNewFieldKey(key)
    setTimeout(() => setNewFieldKey(null), 300)
  }

  const updateFieldLabel = (key, label) => {
    const updated = findingFields.map(f =>
      f.key === key ? { ...f, label } : f
    )
    setFindingFields(updated)
    if (label.trim()) {
      const isDuplicate = findingFields.some(f => f.key !== key && f.label.toLowerCase().trim() === label.toLowerCase().trim())
      if (isDuplicate) {
        toast.error('A field with this name already exists')
        return
      }
      debouncedSaveFields(updated)
    }
  }

  const updateFieldKey = (oldKey, label) => {
    const newKey = label
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, '_')
      .replace(/^_|_$/g, '')
    if (newKey === oldKey) return
    const exists = findingFields.some(f => f.key !== oldKey && f.key === newKey)
    if (!exists && newKey) {
      const updated = findingFields.map(f =>
        f.key === oldKey ? { ...f, key: newKey } : f
      )
      setFindingFields(updated)
      saveFields(updated)
    }
  }

  const updateFieldAiPrompt = (key, aiPrompt) => {
    const updated = findingFields.map(f =>
      f.key === key ? { ...f, aiPrompt } : f
    )
    setFindingFields(updated)
    debouncedSaveFields(updated)
  }

  const removeField = (key) => {
    const updated = findingFields.filter(f => f.key !== key)
    setFindingFields(updated)
    setDeleteModal(null)
    saveFields(updated)
  }

  // --- Default Sections ---
  const addSection = () => {
    const id = `section_${Date.now()}`
    const updated = [...defaultSections, { label: '', order: defaultSections.length, _id: id }]
    setDefaultSections(updated)
    setNewSectionId(id)
    setTimeout(() => setNewSectionId(null), 300)
  }

  const updateSectionLabel = (index, label) => {
    const updated = defaultSections.map((s, i) =>
      i === index ? { ...s, label } : s
    )
    setDefaultSections(updated)
    if (label.trim()) {
      const isDuplicate = defaultSections.some((s, i) => i !== index && s.label.toLowerCase().trim() === label.toLowerCase().trim())
      if (isDuplicate) {
        toast.error('A section with this name already exists')
        return
      }
      debouncedSaveSections(updated)
    }
  }

  const updateSectionDefaultContent = (index, defaultContent) => {
    const updated = defaultSections.map((s, i) =>
      i === index ? { ...s, defaultContent } : s
    )
    setDefaultSections(updated)
    debouncedSaveSections(updated)
  }

  const updateSectionAiPrompt = (index, aiPrompt) => {
    const updated = defaultSections.map((s, i) =>
      i === index ? { ...s, aiPrompt } : s
    )
    setDefaultSections(updated)
    debouncedSaveSections(updated)
  }

  const removeSection = (index) => {
    const updated = defaultSections.filter((_, i) => i !== index)
    setDefaultSections(updated)
    setDeleteModal(null)
    saveSections(updated)
  }

  // --- Default Metadata Fields ---
  const addMetaField = () => {
    const id = `meta_${Date.now()}`
    const updated = [...defaultMetadataFields, { name: '', type: 'text', order: defaultMetadataFields.length, _id: id }]
    setDefaultMetadataFields(updated)
    setNewMetaId(id)
    setTimeout(() => setNewMetaId(null), 300)
  }

  const updateMetaFieldName = (index, name) => {
    const updated = defaultMetadataFields.map((f, i) =>
      i === index ? { ...f, name } : f
    )
    setDefaultMetadataFields(updated)
    if (name.trim()) {
      const isDuplicate = defaultMetadataFields.some((f, i) => i !== index && f.name.toLowerCase().trim() === name.toLowerCase().trim())
      if (isDuplicate) {
        toast.error('A metadata field with this name already exists')
        return
      }
      debouncedSaveMetaFields(updated)
    }
  }

  const updateMetaFieldType = (index, type) => {
    const updated = defaultMetadataFields.map((f, i) =>
      i === index ? { ...f, type } : f
    )
    setDefaultMetadataFields(updated)
    saveMetaFields(updated)
  }

  const removeMetaField = (index) => {
    const updated = defaultMetadataFields.filter((_, i) => i !== index)
    setDefaultMetadataFields(updated)
    setDeleteModal(null)
    saveMetaFields(updated)
  }

  // --- Report Statuses ---
  const addStatus = () => {
    const key = `status_${Date.now()}`
    const updated = [...reportStatuses, { key, label: '', color: 'lavender', order: reportStatuses.length }]
    setReportStatuses(updated)
    setNewStatusKey(key)
    setTimeout(() => setNewStatusKey(null), 300)
  }

  const updateStatusLabel = (key, label) => {
    const updated = reportStatuses.map(s =>
      s.key === key ? { ...s, label } : s
    )
    setReportStatuses(updated)
    if (label.trim()) debouncedSaveStatuses(updated)
  }

  const updateStatusKey = (oldKey, label) => {
    if (!oldKey.startsWith('status_')) return
    const newKey = label
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, '_')
      .replace(/^_|_$/g, '')
    const exists = reportStatuses.some(s => s.key !== oldKey && s.key === newKey)
    if (!exists && newKey) {
      const updated = reportStatuses.map(s =>
        s.key === oldKey ? { ...s, key: newKey } : s
      )
      setReportStatuses(updated)
      saveStatuses(updated)
    }
  }

  const updateStatusColor = (key, color, closeDropdown = false) => {
    const updated = reportStatuses.map(s =>
      s.key === key ? { ...s, color } : s
    )
    setReportStatuses(updated)
    if (closeDropdown) setColorDropdownKey(null)
    // Debounced: the color <input> fires continuously while dragging.
    debouncedSaveStatuses(updated)
  }

  const removeStatus = (key) => {
    const updated = reportStatuses.filter(s => s.key !== key)
    setReportStatuses(updated)
    setDeleteModal(null)
    saveStatuses(updated)
  }

  // --- Severity Colors ---
  const updateSeverityLabel = (key, label) => {
    const updated = severityColors.map(s =>
      s.key === key ? { ...s, label } : s
    )
    setSeverityColors(updated)
    if (label.trim()) debouncedSaveSeverityColors(updated)
  }

  const updateSeverityColor = (key, color, closeDropdown = false) => {
    const updated = severityColors.map(s =>
      s.key === key ? { ...s, color } : s
    )
    setSeverityColors(updated)
    if (closeDropdown) setSevColorDropdownKey(null)
    // Debounced: the color <input> fires continuously while dragging.
    debouncedSaveSeverityColors(updated)
  }

  const defaultSwatches = ['#8B5CF6', '#F59E0B', '#10B981']

  // Build swatch row: starts with 3 defaults, grows as custom colors are added (up to 6 max)
  const swatchColors = (() => {
    const customs = [...new Set(reportStatuses.map(s => s.color))]
      .filter(c => !defaultSwatches.includes(c))
      .reverse()
    const remaining = defaultSwatches.filter(c => !customs.includes(c))
    return [...customs, ...remaining].slice(0, 6)
  })()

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
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-text">Settings</h1>
        <p className="text-text-muted mt-1">Configure your workspace preferences</p>
      </div>

      <div className="flex gap-6 animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
        {/* Sidebar */}
        <div className="w-56 flex-shrink-0">
          <div className="bg-surface border border-border rounded-xl p-2">
            {sidebarSections.map((section) => (
              <button
                key={section.id}
                onClick={() => setActiveSection(section.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  activeSection === section.id
                    ? 'bg-lavender/10 text-lavender'
                    : 'text-text-muted hover:text-text hover:bg-hover'
                }`}
              >
                <section.icon />
                {section.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content. min-w-0 lets wide children (e.g. the MCP config block) scroll
            inside their own box instead of stretching the whole page. */}
        <div className="flex-1 min-w-0" key={activeSection}>
          <div className="animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
          {activeSection === 'account' && (
            <div className="space-y-4">
              {/* Profile Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Profile</h3>
                </div>
                <div className="p-4 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-lavender/20 flex items-center justify-center text-lavender text-sm font-semibold shrink-0">
                      {(profileName || 'U').split(' ').map(n => n[0]).join('').slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-text truncate">{user?.name}</p>
                      <p className="text-xs text-text-muted">@{user?.username}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="Display name"
                      maxLength={50}
                      onKeyDown={(e) => { if (e.key === 'Enter' && profileName.trim() !== user?.name) handleSaveProfile() }}
                      className="flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                    />
                    <button
                      onClick={handleSaveProfile}
                      disabled={profileSaving || profileName.trim() === user?.name}
                      className="px-3 py-2 bg-lavender text-white rounded-lg text-sm font-medium hover:bg-lavender-dark transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {profileSaving ? (
                        <>
                          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          Saving...
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                          Save
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Password Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Change Password</h3>
                </div>
                <div className="p-4 space-y-5">
                  <div>
                    <label className="block text-sm font-medium text-text mb-2">Current Password</label>
                    <div className="relative">
                      <input
                        type={showCurrentPassword ? 'text' : 'password'}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && currentPassword && newPassword && confirmPassword && newPassword === confirmPassword && newPassword.length >= 6) handleChangePassword() }}
                        className="w-full px-3 py-2 pr-10 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                      />
                      <button type="button" onClick={() => setShowCurrentPassword(!showCurrentPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text transition-colors">
                        {showCurrentPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text mb-2">New Password</label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && currentPassword && newPassword && confirmPassword && newPassword === confirmPassword && newPassword.length >= 6) handleChangePassword() }}
                        className="w-full px-3 py-2 pr-10 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                      />
                      <button type="button" onClick={() => setShowNewPassword(!showNewPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text transition-colors">
                        {showNewPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                    <p className="text-xs text-text-muted mt-1">Minimum 6 characters</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text mb-2">Confirm New Password</label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && currentPassword && newPassword && confirmPassword && newPassword === confirmPassword && newPassword.length >= 6) handleChangePassword() }}
                        className="w-full px-3 py-2 pr-10 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                      />
                      <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text transition-colors">
                        {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>

                  {passwordError && (
                    <p className="text-sm text-error">{passwordError}</p>
                  )}

                </div>
                <div className="flex items-center justify-end gap-3 px-4 py-3 border-t border-border">
                  <button
                    onClick={handleChangePassword}
                    disabled={passwordSaving || !currentPassword || !newPassword || !confirmPassword || newPassword !== confirmPassword || newPassword.length < 6}
                    className="px-3 py-2 bg-lavender text-white rounded-lg text-sm font-medium hover:bg-lavender-dark transition-colors flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {passwordSaving ? (
                      <>
                        <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                        Updating...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        Update Password
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* MCP Access Card */}
              <McpAccessCard />
            </div>
          )}

          {activeSection === 'clients' && (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-text-muted">
                  Clients you can pick when creating reports. Renaming updates every report using that client; renaming into an existing one merges them.
                </p>
              </div>

              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Clients</h3>
                </div>

                <div className="p-4 space-y-3">
                  {clientsLoading ? (
                    <p className="text-sm text-text-muted py-4 text-center">Loading…</p>
                  ) : clients.length === 0 ? (
                    <p className="text-sm text-text-muted py-4 text-center">No clients yet</p>
                  ) : (
                    clients.map((c) => (
                      <div key={c._id} className={`flex items-center gap-3 ${c._id === newClientId ? 'animate-slide-in' : ''}`}>
                        <input
                          type="text"
                          value={c.name}
                          autoFocus={c._id === newClientId}
                          onChange={(e) => updateClientName(c._id, e.target.value)}
                          onBlur={() => commitClient(c._id)}
                          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                          placeholder="Client name"
                          className="flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                        />
                        <div className="relative flex-shrink-0">
                          <button
                            onClick={() => setMenuOpenKey(menuOpenKey === `client-${c._id}` ? null : `client-${c._id}`)}
                            className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                          >
                            <KebabIcon />
                          </button>
                          {menuOpenKey === `client-${c._id}` && (
                            <>
                              <Backdrop onClick={() => setMenuOpenKey(null)} />
                              <div className="absolute right-0 top-full mt-1 w-44 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                                <div className="py-1">
                                  <button
                                    onClick={() => { setDeleteModal({ type: 'client', name: c.name, label: c.name }); setMenuOpenKey(null) }}
                                    className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                                  >
                                    <DeleteIcon />
                                    Delete client
                                  </button>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-2 border-t border-border">
                  <button
                    onClick={addClient}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                  >
                    <PlusIcon />
                    Add Client
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'defaults' && (
            <div className="space-y-4">

              <div>
                <p className="text-xs text-text-muted">
                  Defaults are the starting configuration for new reports. Changes here won't affect existing reports.
                </p>
              </div>

              {/* Severity Colors Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Severity Colors</h3>
                </div>

                <div className="px-4 py-3 flex items-center gap-5">
                  {severityColors.map((sev) => (
                    <div key={sev.key} className="relative flex items-center gap-2">
                      <button
                        onClick={() => canEditDefaultSettings && setSevColorDropdownKey(sevColorDropdownKey === sev.key ? null : sev.key)}
                        className={`w-6 h-6 rounded-full border border-border transition-colors flex items-center justify-center ${canEditDefaultSettings ? 'hover:border-lavender/50 cursor-pointer' : 'cursor-default'}`}
                      >
                        <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: sev.color }} />
                      </button>
                      <span className="text-sm text-text">{sev.label}</span>

                      {sevColorDropdownKey === sev.key && (
                        <>
                          <Backdrop onClick={() => setSevColorDropdownKey(null)} />
                          <div className="absolute left-0 top-full mt-1 bg-surface border border-border rounded-xl shadow-lg z-50 p-2">
                            <div className="flex gap-1.5 mb-2">
                              {(() => {
                                const sevDefaults = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#3B82F6']
                                const customs = [...new Set(severityColors.map(s => s.color))]
                                  .filter(c => !sevDefaults.includes(c))
                                  .reverse()
                                const remaining = sevDefaults.filter(c => !customs.includes(c))
                                return [...customs, ...remaining].slice(0, 6)
                              })().map((c) => (
                                <button
                                  key={c}
                                  onClick={() => updateSeverityColor(sev.key, c, true)}
                                  className={`w-5 h-5 rounded-full transition-transform hover:scale-125 ${sev.color === c ? 'ring-2 ring-offset-1 ring-lavender' : ''}`}
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </div>
                            <label className="flex items-center gap-2 px-1 cursor-pointer">
                              <input
                                type="color"
                                value={sev.color}
                                onChange={(e) => updateSeverityColor(sev.key, e.target.value)}
                                className="w-5 h-5 rounded cursor-pointer border-0 p-0 bg-transparent"
                              />
                              <span className="text-xs text-text-muted">Custom</span>
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Report Statuses Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Report Statuses</h3>
                </div>

                <div className="p-4 space-y-3">
                  {reportStatuses.length === 0 ? (
                    <p className="text-sm text-text-muted py-4 text-center">No report statuses</p>
                  ) : (
                    reportStatuses.map((status) => (
                      <div
                        key={status.key}
                        className={`flex items-center gap-3 ${
                          status.key === newStatusKey ? 'animate-slide-in' : ''
                        }`}
                      >
                        {/* Color picker */}
                        <div className="relative flex-shrink-0">
                          <button
                            onClick={() => canEditDefaultSettings && setColorDropdownKey(colorDropdownKey === status.key ? null : status.key)}
                            className={`w-8 h-8 rounded-lg border border-border transition-colors flex items-center justify-center ${canEditDefaultSettings ? 'hover:border-lavender/50 cursor-pointer' : 'cursor-default'}`}
                          >
                            <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: status.color }} />
                          </button>

                          {colorDropdownKey === status.key && (
                            <>
                              <Backdrop onClick={() => setColorDropdownKey(null)} />
                              <div className="absolute left-0 top-full mt-1 bg-surface border border-border rounded-xl shadow-lg z-50 p-2">
                                <div className="flex gap-1.5 mb-2">
                                  {swatchColors.map((c) => (
                                    <button
                                      key={c}
                                      onClick={() => updateStatusColor(status.key, c, true)}
                                      className={`w-5 h-5 rounded-full transition-transform hover:scale-125 ${status.color === c ? 'ring-2 ring-offset-1 ring-lavender' : ''}`}
                                      style={{ backgroundColor: c }}
                                    />
                                  ))}
                                </div>
                                <label className="flex items-center gap-2 px-1 cursor-pointer">
                                  <input
                                    type="color"
                                    value={status.color}
                                    onChange={(e) => updateStatusColor(status.key, e.target.value)}
                                    className="w-5 h-5 rounded cursor-pointer border-0 p-0 bg-transparent"
                                  />
                                  <span className="text-xs text-text-muted">Custom</span>
                                </label>
                              </div>
                            </>
                          )}
                        </div>

                        {/* Label input */}
                        <input
                          type="text"
                          value={status.label}
                          onChange={(e) => updateStatusLabel(status.key, e.target.value)}
                          onBlur={(e) => updateStatusKey(status.key, e.target.value)}
                          readOnly={!canEditDefaultSettings}
                          placeholder="Status name"
                          className={`flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none transition-colors ${canEditDefaultSettings ? 'focus:border-lavender' : 'cursor-default'}`}
                        />

                        {/* Kebab menu */}
                        {canEditDefaultSettings && (
                        <div className="relative flex-shrink-0">
                          <button
                            onClick={() => setMenuOpenKey(menuOpenKey === `status-${status.key}` ? null : `status-${status.key}`)}
                            className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                          >
                            <KebabIcon />
                          </button>

                          {menuOpenKey === `status-${status.key}` && (
                            <>
                              <Backdrop onClick={() => setMenuOpenKey(null)} />
                              <div className="absolute right-0 top-full mt-1 w-44 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                                <div className="py-1">
                                  <button
                                    onClick={() => {
                                      setDeleteModal({ type: 'status', key: status.key, label: status.label })
                                      setMenuOpenKey(null)
                                    }}
                                    className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                                  >
                                    <DeleteIcon />
                                    Delete status
                                  </button>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {canEditDefaultSettings && (
                <div className="p-2 border-t border-border">
                  <button
                    onClick={addStatus}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                  >
                    <PlusIcon />
                    Add Status
                  </button>
                </div>
                )}
              </div>

              {/* Finding Fields Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Finding Fields</h3>
                </div>

                <div className="p-4 space-y-3">
                  {findingFields.length === 0 ? (
                    <p className="text-sm text-text-muted py-4 text-center">No fields yet</p>
                  ) : (
                    findingFields.map((field, index) => (
                      <div
                        key={field.key}
                        className={field.key === newFieldKey ? 'animate-slide-in' : ''}
                      >
                        <div className="flex items-center gap-3">
                          {/* Label input */}
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => updateFieldLabel(field.key, e.target.value)}
                            onBlur={(e) => updateFieldKey(field.key, e.target.value)}
                            readOnly={!canEditDefaultSettings}
                            placeholder="Field name"
                            className={`flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none transition-colors ${canEditDefaultSettings ? 'focus:border-lavender' : 'cursor-default'}`}
                          />

                          {/* AI prompt expand/collapse */}
                          {canEditDefaultSettings && (
                          <button
                            onClick={() => setExpandedDefault(expandedDefault === `field-${field.key}` ? null : `field-${field.key}`)}
                            className={`p-2 rounded-lg hover:bg-hover transition-colors cursor-pointer ${field.aiPrompt ? 'text-lavender' : 'text-text-muted hover:text-text'}`}
                            title="AI prompt instructions"
                          >
                            <AIIcon />
                          </button>
                          )}

                          {/* Kebab menu */}
                          {canEditDefaultSettings && (
                          <div className="relative flex-shrink-0">
                            <button
                              onClick={() => setMenuOpenKey(menuOpenKey === field.key ? null : field.key)}
                              className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                            >
                              <KebabIcon />
                            </button>

                            {menuOpenKey === field.key && (
                              <>
                                <Backdrop onClick={() => setMenuOpenKey(null)} />
                                <div className="absolute right-0 top-full mt-1 w-44 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                                  <div className="py-1">
                                    <button
                                      onClick={() => {
                                        setDeleteModal({ type: 'field', key: field.key, label: field.label })
                                        setMenuOpenKey(null)
                                      }}
                                      className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                                    >
                                      <DeleteIcon />
                                      Delete field
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                          )}
                        </div>

                        {/* AI prompt textarea */}
                        {expandedDefault === `field-${field.key}` && (
                          <div className="mt-2 animate-fade-in">
                            <textarea
                              value={field.aiPrompt || ''}
                              onChange={(e) => updateFieldAiPrompt(field.key, e.target.value)}
                              placeholder={`Extra instructions for generating "${field.label || 'this field'}" content, e.g. "Focus on business impact" or "Include step-by-step remediation"`}
                              rows={3}
                              className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender resize-y min-h-[60px]"
                            />
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Add Field */}
                {canEditDefaultSettings && (
                <div className="p-2 border-t border-border">
                  <button
                    onClick={addField}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                  >
                    <PlusIcon />
                    Add Field
                  </button>
                </div>
                )}
              </div>

              {/* Default Sections Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Default Sections</h3>
                </div>

                <div className="p-4 space-y-3">
                  {defaultSections.length === 0 ? (
                    <p className="text-sm text-text-muted py-4 text-center">No default sections</p>
                  ) : (
                    defaultSections.map((section, index) => (
                      <div
                        key={section._id || `section-${index}`}
                        className={section._id === newSectionId ? 'animate-slide-in' : ''}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="text"
                            value={section.label}
                            onChange={(e) => updateSectionLabel(index, e.target.value)}
                            readOnly={!canEditDefaultSettings}
                            placeholder="Section name"
                            className={`flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none transition-colors ${canEditDefaultSettings ? 'focus:border-lavender' : 'cursor-default'}`}
                          />

                          {/* Expand/collapse chevron for default content */}
                          {canEditDefaultSettings && (
                          <button
                            onClick={() => setExpandedDefault(expandedDefault === `section-${index}` ? null : `section-${index}`)}
                            className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                            title="Default content"
                          >
                            <ChevronIcon expanded={expandedDefault === `section-${index}`} />
                          </button>
                          )}

                          {/* AI prompt expand/collapse */}
                          {canEditDefaultSettings && (
                          <button
                            onClick={() => setExpandedDefault(expandedDefault === `section-ai-${index}` ? null : `section-ai-${index}`)}
                            className={`p-2 rounded-lg hover:bg-hover transition-colors cursor-pointer ${section.aiPrompt ? 'text-lavender' : 'text-text-muted hover:text-text'}`}
                            title="AI prompt instructions"
                          >
                            <AIIcon />
                          </button>
                          )}

                          {canEditDefaultSettings && (
                          <div className="relative flex-shrink-0">
                            <button
                              onClick={() => setMenuOpenKey(menuOpenKey === `section-${index}` ? null : `section-${index}`)}
                              className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                            >
                              <KebabIcon />
                            </button>

                            {menuOpenKey === `section-${index}` && (
                              <>
                                <Backdrop onClick={() => setMenuOpenKey(null)} />
                                <div className="absolute right-0 top-full mt-1 w-44 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                                  <div className="py-1">
                                    <button
                                      onClick={() => {
                                        setDeleteModal({ type: 'section', index, label: section.label })
                                        setMenuOpenKey(null)
                                      }}
                                      className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                                    >
                                      <DeleteIcon />
                                      Delete section
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                          )}
                        </div>

                        {/* Default content editor */}
                        {expandedDefault === `section-${index}` && (
                          <div className="mt-2 animate-fade-in border border-border rounded-xl overflow-hidden">
                            <RichTextEditor
                              content={section.defaultContent || ''}
                              onChange={(html) => updateSectionDefaultContent(index, html)}
                              placeholder="Default content when section is created..."
                              showShortcuts={false}
                            />
                          </div>
                        )}

                        {/* AI prompt textarea */}
                        {expandedDefault === `section-ai-${index}` && (
                          <div className="mt-2 animate-fade-in">
                            <textarea
                              value={section.aiPrompt || ''}
                              onChange={(e) => updateSectionAiPrompt(index, e.target.value)}
                              placeholder={`Extra instructions for generating "${section.label || 'this section'}" content, e.g. "Keep it under 200 words" or "Include a risk rating table"`}
                              rows={3}
                              className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender resize-y min-h-[60px]"
                            />
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {canEditDefaultSettings && (
                <div className="p-2 border-t border-border">
                  <button
                    onClick={addSection}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                  >
                    <PlusIcon />
                    Add Section
                  </button>
                </div>
                )}
              </div>

              {/* Default Metadata Fields Card */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Default Metadata Fields</h3>
                </div>

                <div className="p-4 space-y-3">
                  {defaultMetadataFields.length === 0 ? (
                    <p className="text-sm text-text-muted py-4 text-center">No default metadata fields</p>
                  ) : (
                    defaultMetadataFields.map((field, index) => (
                      <div
                        key={field._id || `meta-${index}`}
                        className={`flex items-center gap-3 ${
                          field._id === newMetaId ? 'animate-slide-in' : ''
                        }`}
                      >
                        <input
                          type="text"
                          value={field.name}
                          onChange={(e) => updateMetaFieldName(index, e.target.value)}
                          readOnly={!canEditDefaultSettings}
                          placeholder="Field name"
                          className={`flex-1 px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted focus:outline-none transition-colors ${canEditDefaultSettings ? 'focus:border-lavender' : 'cursor-default'}`}
                        />

                        <div className="relative flex-shrink-0">
                          <button
                            onClick={() => canEditDefaultSettings && setMetaTypeDropdown(metaTypeDropdown === index ? null : index)}
                            className={`min-w-[5.5rem] px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text transition-colors flex items-center justify-between gap-1.5 ${canEditDefaultSettings ? 'hover:border-lavender/50 cursor-pointer' : 'cursor-default'}`}
                          >
                            {field.type === 'date' ? 'Date' : 'Text'}
                            <svg className={`w-3.5 h-3.5 text-text-muted transition-transform ${metaTypeDropdown === index ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </button>

                          {metaTypeDropdown === index && (
                            <>
                              <Backdrop onClick={() => setMetaTypeDropdown(null)} />
                              <div className="absolute right-0 top-full mt-1 w-28 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                                {[{ value: 'text', label: 'Text' }, { value: 'date', label: 'Date' }].map((opt) => (
                                  <button
                                    key={opt.value}
                                    onClick={() => {
                                      updateMetaFieldType(index, opt.value)
                                      setMetaTypeDropdown(null)
                                    }}
                                    className={`w-full px-3 py-2 text-sm text-left transition-colors flex items-center justify-between ${
                                      field.type === opt.value ? 'text-lavender bg-lavender/5' : 'text-text hover:bg-hover'
                                    }`}
                                  >
                                    {opt.label}
                                    {field.type === opt.value && (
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

                        {canEditDefaultSettings && (
                        <div className="relative flex-shrink-0">
                          <button
                            onClick={() => setMenuOpenKey(menuOpenKey === `meta-${index}` ? null : `meta-${index}`)}
                            className="p-2 text-text-muted hover:text-text rounded-lg hover:bg-hover transition-colors cursor-pointer"
                          >
                            <KebabIcon />
                          </button>

                          {menuOpenKey === `meta-${index}` && (
                            <>
                              <Backdrop onClick={() => setMenuOpenKey(null)} />
                              <div className="absolute right-0 top-full mt-1 w-44 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                                <div className="py-1">
                                  <button
                                    onClick={() => {
                                      setDeleteModal({ type: 'meta', index, label: field.name })
                                      setMenuOpenKey(null)
                                    }}
                                    className="w-full px-4 py-2.5 text-sm text-left text-error hover:bg-hover transition-colors flex items-center gap-3"
                                  >
                                    <DeleteIcon />
                                    Delete field
                                  </button>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {canEditDefaultSettings && (
                <div className="p-2 border-t border-border">
                  <button
                    onClick={addMetaField}
                    className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-text-muted hover:text-text hover:bg-hover rounded-lg transition-colors"
                  >
                    <PlusIcon />
                    Add Field
                  </button>
                </div>
                )}
              </div>




            </div>
          )}

          {activeSection === 'ai' && (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-text-muted">
                  Configure the AI provider used for generating report content. API keys are encrypted at rest.
                </p>
              </div>

              {/* Off */}
              <button
                onClick={() => handleProviderChange('off')}
                className={`w-full px-4 py-3 text-sm rounded-xl border transition-colors text-left flex items-center gap-2 ${
                  aiConfig.provider === 'off'
                    ? 'bg-lavender/10 border-lavender text-lavender'
                    : 'bg-surface border-border text-text-muted hover:text-text hover:border-lavender/50'
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${aiConfig.provider === 'off' ? 'bg-lavender' : 'bg-border'}`} />
                <span className="font-medium">Off</span>
                <span className="text-xs text-text-muted/70">— no AI; hides the Generate button in the editor</span>
              </button>

              {/* Local Provider */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Local</h3>
                  <p className="text-xs text-text-muted mt-0.5">Runs on your machine. Data never leaves your network.</p>
                </div>
                <div className="px-4 py-3 space-y-3">
                  <button
                    onClick={() => handleProviderChange('ollama')}
                    className={`w-full px-3 py-2 text-sm rounded-lg border transition-colors text-left flex items-center gap-2 ${
                      aiConfig.provider === 'ollama'
                        ? 'bg-lavender/10 border-lavender text-lavender'
                        : 'border-border text-text-muted hover:text-text hover:border-lavender/50'
                    }`}
                  >
                    <div className={`w-2 h-2 rounded-full ${aiConfig.provider === 'ollama' ? 'bg-lavender' : 'bg-border'}`} />
                    Ollama
                  </button>

                  {aiConfig.provider === 'ollama' && (
                    <div className="space-y-3 pl-4 border-l-2 border-lavender/20">
                      <p className="text-xs text-text-muted">
                        Runs entirely on your machine — nothing leaves your network. Make sure <a href="https://ollama.com/download" target="_blank" rel="noreferrer" className="text-lavender hover:underline">Ollama</a> is running, then download a model below.
                      </p>

                      <div>
                        <label className="block text-xs text-text-muted mb-1">Server URL</label>
                        <input
                          type="text"
                          value={aiConfig.ollamaUrl}
                          onChange={(e) => updateAiField('ollamaUrl', e.target.value)}
                          placeholder="http://host.docker.internal:11434"
                          className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender"
                        />
                        <p className="text-[11px] text-text-muted/70 mt-1">Use <code className="px-1 py-0.5 bg-hover rounded">host.docker.internal:11434</code> for an Ollama on your machine, or <code className="px-1 py-0.5 bg-hover rounded">ollama:11434</code> for the bundled one — not <code className="px-1 py-0.5 bg-hover rounded">localhost</code>.</p>
                      </div>

                      <div>
                        <label className="block text-xs text-text-muted mb-1">Model</label>
                        <ModelSelect
                          value={aiConfig.ollamaModel}
                          onChange={(v) => updateAiField('ollamaModel', v)}
                          models={availableModels}
                          loading={modelsLoading}
                          error={modelsError}
                          placeholder="No model yet — download one below"
                          docsUrl="https://ollama.com/library"
                        />
                      </div>

                      {/* Download a model — no terminal needed */}
                      <div className="bg-bg/60 border border-border rounded-lg p-3 space-y-2.5">
                        <p className="text-xs font-medium text-text">Download a model</p>
                        {pulling ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs text-text-muted gap-2">
                              <span className="truncate">{pullStatus || 'Downloading…'}</span>
                              <span className="flex items-center gap-2 shrink-0">
                                {pullPercent}%
                                <button onClick={cancelPull} className="text-text-muted hover:text-error transition-colors" title="Cancel">Cancel</button>
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-hover rounded-full overflow-hidden">
                              <div className="h-full bg-lavender transition-all duration-300" style={{ width: `${pullPercent}%` }} />
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap gap-1.5">
                              {['qwen3', 'llama3.2', 'mistral', 'phi3'].map((m) => (
                                <button
                                  key={m}
                                  onClick={() => pullOllamaModel(m)}
                                  className="px-2.5 py-1 text-xs rounded-lg bg-surface border border-border text-text-muted hover:text-text hover:border-lavender/50 transition-colors"
                                >
                                  {m}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={customModel}
                                onChange={(e) => setCustomModel(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') pullOllamaModel(customModel) }}
                                placeholder="…or any model name (e.g. gemma3:4b)"
                                className="flex-1 px-2.5 py-1.5 text-xs bg-surface border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender"
                              />
                              <button
                                onClick={() => pullOllamaModel(customModel)}
                                disabled={!customModel.trim()}
                                className="px-3 py-1.5 text-xs font-medium bg-lavender text-white rounded-lg hover:bg-lavender-dark transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                Download
                              </button>
                            </div>
                            <p className="text-[11px] text-text-muted/70">Browse all models at <a href="https://ollama.com/library" target="_blank" rel="noreferrer" className="text-lavender hover:underline">ollama.com/library</a>.</p>
                          </>
                        )}
                        {pullError && <p className="text-xs text-error">{pullError}</p>}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Cloud Providers */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border">
                  <h3 className="text-sm font-medium text-text">Cloud Providers</h3>
                  <p className="text-xs text-text-muted mt-0.5">Data is sent to third-party APIs.</p>
                </div>
                <div className="px-4 py-3 space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { key: 'openai', label: 'OpenAI' },
                      { key: 'anthropic', label: 'Anthropic' },
                      { key: 'gemini', label: 'Gemini' },
                    ].map((p) => (
                      <button
                        key={p.key}
                        onClick={() => handleProviderChange(p.key)}
                        className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                          aiConfig.provider === p.key
                            ? 'bg-lavender/10 border-lavender text-lavender'
                            : 'border-border text-text-muted hover:text-text hover:border-lavender/50'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {aiConfig.provider === 'openai' && (
                    <CloudProviderConfig
                      aiConfig={aiConfig} updateAiField={updateAiField} handleKeyFocus={handleKeyFocus} handleKeySave={handleKeySave} removeKey={removeKey}
                      availableModels={availableModels} modelsLoading={modelsLoading} modelsError={modelsError}
                      keyField="openaiKey" modelField="openaiModel" keyPlaceholder="sk-..." modelPlaceholder="gpt-4o"
                      getKeyUrl="https://platform.openai.com/api-keys" docsUrl="https://platform.openai.com/docs/models"
                    />
                  )}
                  {aiConfig.provider === 'anthropic' && (
                    <CloudProviderConfig
                      aiConfig={aiConfig} updateAiField={updateAiField} handleKeyFocus={handleKeyFocus} handleKeySave={handleKeySave} removeKey={removeKey}
                      availableModels={availableModels} modelsLoading={modelsLoading} modelsError={modelsError}
                      keyField="anthropicKey" modelField="anthropicModel" keyPlaceholder="sk-ant-..." modelPlaceholder="claude-sonnet-4-5-20250929"
                      getKeyUrl="https://console.anthropic.com/settings/keys" docsUrl="https://docs.anthropic.com/en/docs/about-claude/models/overview"
                    />
                  )}
                  {aiConfig.provider === 'gemini' && (
                    <CloudProviderConfig
                      aiConfig={aiConfig} updateAiField={updateAiField} handleKeyFocus={handleKeyFocus} handleKeySave={handleKeySave} removeKey={removeKey}
                      availableModels={availableModels} modelsLoading={modelsLoading} modelsError={modelsError}
                      keyField="geminiKey" modelField="geminiModel" keyPlaceholder="AI..." modelPlaceholder="gemini-2.0-flash"
                      getKeyUrl="https://aistudio.google.com/apikey" docsUrl="https://ai.google.dev/gemini-api/docs/models"
                    />
                  )}
                </div>
              </div>

              {/* System Prompt */}
              <div className="bg-surface border border-border rounded-xl">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium text-text">System Prompt</h3>
                    <p className="text-xs text-text-muted mt-0.5">Instructions given to the AI for every generation.</p>
                  </div>
                  {aiConfig.systemPrompt && aiConfig.systemPrompt !== DEFAULT_SYSTEM_PROMPT && (
                    <button
                      onClick={() => updateAiField('systemPrompt', DEFAULT_SYSTEM_PROMPT)}
                      className="text-xs text-text-muted hover:text-warning transition-colors flex-shrink-0"
                    >
                      Reset to default
                    </button>
                  )}
                </div>
                <div className="px-4 py-3">
                  <textarea
                    value={aiConfig.systemPrompt || DEFAULT_SYSTEM_PROMPT}
                    onChange={(e) => updateAiField('systemPrompt', e.target.value)}
                    rows={8}
                    className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender resize-y min-h-[120px] font-mono leading-relaxed"
                  />
                </div>
              </div>
            </div>
          )}


          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={!!deleteModal}
        onClose={() => setDeleteModal(null)}
        onConfirm={() => {
          if (deleteModal?.type === 'field') removeField(deleteModal.key)
          else if (deleteModal?.type === 'section') removeSection(deleteModal.index)
          else if (deleteModal?.type === 'meta') removeMetaField(deleteModal.index)
          else if (deleteModal?.type === 'status') removeStatus(deleteModal.key)
          else if (deleteModal?.type === 'client') handleDeleteClient(deleteModal.name)
        }}
        title={deleteModal?.type === 'section' ? 'Delete Section' : deleteModal?.type === 'status' ? 'Delete Status' : deleteModal?.type === 'client' ? 'Remove Client' : 'Delete Field'}
        message={deleteModal?.type === 'client'
          ? `Remove "${deleteModal?.label}"? It will be cleared from any reports using it; the reports themselves stay.`
          : `Are you sure you want to delete "${deleteModal?.label || 'this item'}"?`}
        confirmLabel={deleteModal?.type === 'client' ? 'Remove' : 'Delete'}
        danger
      />

    </Layout>
  )
}

const MCP_DOCS_URL = 'https://github.com/izzysec/nullreport/blob/main/docs/mcp.md'

function McpAccessCard() {
  const [token, setToken] = useState(null)   // the freshly generated token, shown once
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(null)

  const generate = async () => {
    setBusy(true); setError(null)
    try {
      const res = await generateMcpToken()
      setToken(res.token)
      setCopied(false)
    } catch (e) {
      setError(e.message || 'Could not generate a token')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async () => {
    setBusy(true); setError(null)
    try {
      await revokeMcpToken()
      setToken(null)
    } catch (e) {
      setError(e.message || 'Could not revoke')
    } finally {
      setBusy(false)
    }
  }

  const configBlock = token ? `{
  "mcpServers": {
    "nullreport": {
      "command": "npx",
      "args": ["-y", "nullreport-mcp"],
      "env": {
        "NULLREPORT_URL": "${window.location.origin}",
        "NULLREPORT_TOKEN": "${token}",
        "NULLREPORT_OUTPUT_DIR": "~/nullreport-exports"
      }
    }
  }
}` : ''

  const copyConfig = () => {
    navigator.clipboard?.writeText(configBlock).then(() => { setCopied(true) }).catch(() => {})
  }

  return (
    <div className="bg-surface border border-border rounded-xl">
      <div className="px-4 py-3 border-b border-border">
        <h3 className="text-sm font-medium text-text">MCP Access</h3>
      </div>
      <div className="p-4 space-y-3">
        <p className="text-xs text-text-muted leading-relaxed">
          Connect an AI client (Claude Desktop, Cursor, Claude Code) to this NullReport instance.
          Generate a token, then paste the config into your client's MCP settings.
          See the <a href={MCP_DOCS_URL} target="_blank" rel="noopener noreferrer" className="text-lavender hover:underline">setup guide</a>.
        </p>

        {!token ? (
          <div className="flex items-center gap-4">
            <button type="button" onClick={generate} disabled={busy}
              className="px-3 py-2 bg-lavender text-white rounded-lg text-sm font-medium hover:bg-lavender-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              {busy ? 'Generating…' : 'Generate token'}
            </button>
            <button type="button" onClick={revoke} disabled={busy}
              className="text-xs text-text-muted hover:text-red-400 transition-colors disabled:opacity-50">
              Revoke existing token
            </button>
          </div>
        ) : (
          <div className="space-y-2 animate-fade-in">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-amber-400">Shown once — copy it now. Generating again invalidates it.</p>
              <button type="button" onClick={copyConfig}
                className="shrink-0 px-3 py-1.5 bg-lavender text-white rounded-lg text-xs font-medium hover:bg-lavender-dark transition-colors">
                {copied ? 'Copied' : 'Copy config'}
              </button>
            </div>
            <pre className="text-[11px] bg-bg border border-border rounded-lg p-3 overflow-x-auto whitespace-pre text-text"><code>{configBlock}</code></pre>
            <button type="button" onClick={() => setToken(null)}
              className="text-xs text-text-muted hover:text-text transition-colors">
              Done
            </button>
          </div>
        )}

        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    </div>
  )
}

// Shared Icons
const ChevronIcon = ({ expanded }) => (
  <svg className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
)

const KebabIcon = () => (
  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
)

const DeleteIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
  </svg>
)

const PlusIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
  </svg>
)

const UserIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
)

const DefaultsIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
  </svg>
)

const ClientsIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0H5m14 0h2M5 21H3m4-14h.01M11 7h.01M7 11h.01M11 11h.01M7 15h.01M11 15h.01" />
  </svg>
)


const AIIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714a2.25 2.25 0 00.659 1.591L19 14.5M14.25 3.104c.251.023.501.05.75.082M19 14.5l-2.47 2.47a2.25 2.25 0 01-1.591.659H9.061a2.25 2.25 0 01-1.591-.659L5 14.5m14 0V17a2 2 0 01-2 2H7a2 2 0 01-2-2v-2.5" />
  </svg>
)


const EyeIcon = () => (
  <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
  </svg>
)

const EyeOffIcon = () => (
  <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L6.59 6.59m7.532 7.532l3.29 3.29M3 3l18 18" />
  </svg>
)

// Cloud provider (key + model). The model picker only appears once the key
// is valid and the live model list loads — otherwise we guide the user to a
// valid key, with a link to where to create one.
function CloudProviderConfig({ aiConfig, updateAiField, handleKeyFocus, handleKeySave, removeKey, availableModels, modelsLoading, modelsError, keyField, modelField, keyPlaceholder, modelPlaceholder, getKeyUrl, docsUrl }) {
  const hasModels = availableModels.length > 0
  const hasKey = !!aiConfig[keyField]
  return (
    <div className="space-y-3 pt-2">
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="text-xs text-text-muted">API Key</label>
          <div className="flex items-center gap-3">
            {hasKey && <button onClick={() => removeKey(keyField)} className="text-[11px] text-text-muted hover:text-error transition-colors">Remove</button>}
            <a href={getKeyUrl} target="_blank" rel="noreferrer" className="text-[11px] text-lavender hover:underline">Get your API key →</a>
          </div>
        </div>
        <input
          type="password"
          value={aiConfig[keyField]}
          onChange={(e) => updateAiField(keyField, e.target.value)}
          onFocus={() => handleKeyFocus(keyField)}
          onBlur={(e) => handleKeySave(keyField, e.target.value)}
          placeholder={keyPlaceholder}
          className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender"
        />
      </div>

      {hasModels ? (
        <div>
          <label className="block text-xs text-text-muted mb-1">Model</label>
          <ModelSelect
            value={aiConfig[modelField]}
            onChange={(v) => updateAiField(modelField, v)}
            models={availableModels}
            loading={modelsLoading}
            error={modelsError}
            placeholder={modelPlaceholder}
            docsUrl={docsUrl}
          />
        </div>
      ) : (
        <p className="text-xs text-text-muted">
          {modelsLoading
            ? 'Checking your key…'
            : modelsError
              ? <span className="text-error">{modelsError}</span>
              : 'Add a valid API key above to choose a model.'}
          {' · '}
          <a href={docsUrl} target="_blank" rel="noreferrer" className="text-lavender hover:underline">available models</a>
        </p>
      )}
    </div>
  )
}

function ModelSelect({ value, onChange, models, loading, error, placeholder, docsUrl }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  // If loading, show spinner input
  if (loading) {
    return (
      <div className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text-muted flex items-center gap-2">
        <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
        Loading models...
      </div>
    )
  }

  // Fallback to free text if error or no models
  if (error || !models.length) {
    return (
      <div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender"
        />
        {error && <p className="text-xs text-error mt-1">{error}</p>}
        <p className="text-[11px] text-text-muted/70 mt-1">
          {error ? 'Fix the key to load the list, or type a model name' : 'Type a model name'}
          {docsUrl && <> — see the <a href={docsUrl} target="_blank" rel="noreferrer" className="text-lavender hover:underline">available models</a></>}.
        </p>
      </div>
    )
  }

  const showSearch = models.length > 5
  const filtered = search
    ? models.filter(m => m.name.toLowerCase().includes(search.toLowerCase()) || m.id.toLowerCase().includes(search.toLowerCase()))
    : models

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="w-full px-3 py-2 text-sm bg-bg border border-border rounded-lg text-text transition-colors flex items-center justify-between gap-1.5 hover:border-lavender/50 cursor-pointer focus:outline-none focus:border-lavender"
      >
        <span className={value ? 'text-text' : 'text-text-muted/50'}>{value || placeholder}</span>
        <svg className={`w-3.5 h-3.5 text-text-muted transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <>
          <Backdrop onClick={() => { setOpen(false); setSearch('') }} />
          <div className="absolute left-0 right-0 top-full mt-1 bg-surface border border-border rounded-xl shadow-lg z-50 overflow-hidden">
            {showSearch && (
              <div className="p-2 border-b border-border">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search models..."
                  autoFocus
                  className="w-full px-2.5 py-1.5 text-sm bg-bg border border-border rounded-lg text-text placeholder:text-text-muted/50 focus:outline-none focus:border-lavender"
                />
              </div>
            )}
            <div className="max-h-48 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="px-3 py-2 text-sm text-text-muted">No models found</p>
              ) : (
                filtered.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => { onChange(m.id); setOpen(false); setSearch('') }}
                    className={`w-full px-3 py-2 text-sm text-left transition-colors flex items-center justify-between ${
                      value === m.id ? 'text-lavender bg-lavender/5' : 'text-text hover:bg-hover'
                    }`}
                  >
                    <span className="truncate">{m.name}</span>
                    {value === m.id && (
                      <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default Settings
