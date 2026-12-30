import { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTheme } from '../context/ThemeContext'
import { useAuth } from '../context/AuthContext'
import Logo from './Logo'
import SearchModal from './SearchModal'
import { usePermissions } from '../hooks/usePermissions'
import { useReportTitle } from '../context/ReportTitleContext'
import api from '../services/api'

// Documentation lives in the repo's docs folder on GitHub.
const DOCS_URL = 'https://github.com/izzysec/nullreport/tree/main/docs'
const UPDATE_DOCS_URL = 'https://github.com/izzysec/nullreport/blob/main/docs/getting-started.md#data-backups-and-updates'
const RELEASES_URL = 'https://github.com/izzysec/nullreport/releases'

// Release page for a tag, or the releases list when the tag is unknown.
function releaseUrlFor(tag) {
  return tag ? `${RELEASES_URL}/tag/${encodeURIComponent(tag)}` : RELEASES_URL
}

function Navbar() {
  const { reportTitle: reportTitleFromContext } = useReportTitle()
  const location = useLocation()
  const navigate = useNavigate()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const { darkMode, toggleDarkMode } = useTheme()
  const { user, logout } = useAuth()
  const { canManageUsers } = usePermissions()

  // Detect if Mac for keyboard shortcut display
  const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0

  // App version + update check (GET /api/version fails soft when offline).
  const [versionInfo, setVersionInfo] = useState(null)
  useEffect(() => {
    api.get('/version').then(setVersionInfo).catch(() => {})
  }, [])

  // Keyboard shortcut for search (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Check if we're in the report editor
  const isReportEditor = location.pathname.startsWith('/reports/')
  const reportId = isReportEditor ? location.pathname.split('/')[2] : null

  const reportTitle = isReportEditor ? (reportTitleFromContext || 'Report') : null

  // Animate bubble exit
  const [bubbleState, setBubbleState] = useState(isReportEditor ? 'open' : 'closed')
  const lastTitleRef = useRef(reportTitle)
  if (reportTitle) lastTitleRef.current = reportTitle

  useEffect(() => {
    if (isReportEditor) {
      setBubbleState('open')
    } else if (bubbleState === 'open') {
      setBubbleState('closing')
    }
  }, [isReportEditor])

  return (
    <div className="fixed top-0 left-0 right-0 z-50 flex justify-center p-4">
      <nav className="flex items-center gap-1 bg-surface border border-border rounded-2xl p-1.5 shadow-md">
        {/* Logo */}
        <div className="group flex items-center h-10 px-2 rounded-xl text-lavender cursor-default select-none">
          <Logo size={20} className="text-lavender shrink-0" />
          <div className="overflow-hidden max-w-0 group-hover:max-w-[120px] transition-[max-width] duration-300 ease-out">
            <span className="pl-2 whitespace-nowrap font-semibold text-sm">
              <span className="text-lavender">null</span><span className="text-text">report</span>
            </span>
          </div>
        </div>

        {/* Reports Nav Item */}
        <Link
          to="/"
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            location.pathname === '/' || isReportEditor
              ? 'bg-hover text-text'
              : 'text-text-muted hover:bg-hover hover:text-text'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Reports
        </Link>

        {/* Report Breadcrumb Bubble - Squished between Reports and Templates */}
        {bubbleState !== 'closed' && (
          <div
            className={bubbleState === 'closing' ? 'animate-bubble-shrink' : 'animate-bubble-grow'}
            onAnimationEnd={() => { if (bubbleState === 'closing') setBubbleState('closed') }}
          >
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-lavender/15 border border-lavender/30 rounded-full">
              <div className="w-1.5 h-1.5 bg-lavender rounded-full shrink-0" />
              <span className="text-sm font-medium text-text truncate max-w-[180px]">{reportTitle || lastTitleRef.current}</span>
            </div>
          </div>
        )}

        {/* Templates Nav Item */}
        <Link
          to="/templates"
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            location.pathname === '/templates' || location.pathname.startsWith('/templates')
              ? 'bg-hover text-text'
              : 'text-text-muted hover:bg-hover hover:text-text'
          }`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
          </svg>
          Templates
        </Link>

        {/* User Dropdown */}
        <div className="relative">
          {/* Update-available dot, so it's visible without opening the menu. */}
          {versionInfo?.updateAvailable && (
            <span
              className="pointer-events-none absolute -right-0.5 -top-0.5 z-10 h-2.5 w-2.5 rounded-full bg-amber-400 shadow"
              title={`Update available: ${versionInfo.latest}`}
            />
          )}
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-lavender text-white text-sm font-medium hover:bg-lavender-dark transition-colors"
          >
            <span>{user?.name || 'User'}</span>
            <svg className={`w-4 h-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {/* Dropdown Menu */}
          {dropdownOpen && (
            <>
              <div className="fixed inset-0" onClick={() => setDropdownOpen(false)} />
              <div className="absolute right-0 mt-2 w-64 bg-surface border border-border rounded-xl shadow-lg overflow-hidden">
                {/* Search */}
                <div className="py-1 border-b border-border">
                  <button
                    onClick={() => { setSearchOpen(true); setDropdownOpen(false) }}
                    className="w-full flex items-center justify-between px-4 py-2 text-sm text-text hover:bg-hover transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-text-muted"><SearchIcon /></span>
                      <span>Search</span>
                    </div>
                    <kbd className="px-1.5 py-0.5 bg-hover rounded text-xs text-text-muted">{isMac ? 'Cmd+K' : 'Ctrl+K'}</kbd>
                  </button>
                </div>

                {/* User Info */}
                <div className="px-4 py-3 border-b border-border">
                  <p className="font-medium text-text">{user?.name || 'User'}</p>
                  <p className="text-xs text-text-muted mt-0.5">@{user?.username}</p>
                </div>

                {/* Account Section */}
                <div className="py-1">
                  {canManageUsers && (
                    <DropdownItem icon={<UsersIcon />} label="Users" onClick={() => { navigate('/users'); setDropdownOpen(false) }} />
                  )}
                  <DropdownItem icon={<SettingsIcon />} label="Settings" onClick={() => { navigate('/settings'); setDropdownOpen(false) }} />
                </div>

                <div className="border-t border-border py-1">
                  <DropdownItem icon={<BookIcon />} label="Help & Docs" onClick={() => { window.open(DOCS_URL, '_blank', 'noopener,noreferrer'); setDropdownOpen(false) }} />
                </div>

                {/* Theme Toggle */}
                <div className="border-t border-border px-4 py-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <MoonIcon />
                      <span className="text-sm text-text">Dark Mode</span>
                    </div>
                    <button
                      onClick={toggleDarkMode}
                      className={`relative w-10 h-6 rounded-full transition-colors ${darkMode ? 'bg-lavender' : 'bg-border'}`}
                    >
                      <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${darkMode ? 'left-5' : 'left-1'}`} />
                    </button>
                  </div>
                </div>

                {/* Logout */}
                <div className="border-t border-border py-1">
                  <DropdownItem icon={<LogoutIcon />} label="Log Out" danger onClick={() => { setDropdownOpen(false); logout() }} />
                </div>

                {/* Version + update check */}
                {versionInfo?.version && (
                  <div className="border-t border-border px-4 py-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-text-muted">{formatVersion(versionInfo.version)}</span>
                      {versionInfo.updateAvailable && (
                        <a
                          href={releaseUrlFor(versionInfo.latest)}
                          target="_blank"
                          rel="noreferrer"
                          title={`Latest: ${versionInfo.latest}. View release notes`}
                          className="flex items-center gap-1 text-[11px] font-medium text-lavender hover:underline"
                        >
                          {versionInfo.latest} available
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                          </svg>
                        </a>
                      )}
                    </div>
                    {versionInfo.updateAvailable && (
                      <a
                        href={UPDATE_DOCS_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 block text-[11px] text-text-muted hover:text-text hover:underline"
                      >
                        How to update →
                      </a>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </nav>

      {/* Search Modal */}
      <SearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

// Semver versions render as "v1.2.3"; build labels (dev / edge) render as-is.
function formatVersion(v) {
  return /^\d+\.\d+\.\d+/.test(v) ? `v${v.replace(/^v/, '')}` : v
}

function DropdownItem({ icon, label, danger, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center justify-between px-4 py-2 text-sm transition-colors ${
        danger ? 'text-error hover:bg-error/5' : 'text-text hover:bg-hover'
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={danger ? 'text-error' : 'text-text-muted'}>{icon}</span>
        <span>{label}</span>
      </div>
    </button>
  )
}

// Icons
const SettingsIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
)

const UsersIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
  </svg>
)

const BookIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
)

const MoonIcon = () => (
  <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
  </svg>
)

const LogoutIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
  </svg>
)

const SearchIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
  </svg>
)

export default Navbar
