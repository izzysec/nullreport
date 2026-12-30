import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import Layout from '../components/Layout'
import Button from '../components/ui/Button'
import ConfirmModal from '../components/ui/ConfirmModal'
import { useModalAnimation } from '../hooks/useModalAnimation'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/ui/Toast'
import * as usersService from '../services/users'

const roleColors = {
  admin: 'bg-lavender/10 text-lavender',
  editor: 'bg-blue-500/10 text-blue-500',
  viewer: 'bg-text-muted/10 text-text-muted',
}

const roleLabels = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
}

function Users() {
  const { user: currentUser } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()

  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [menuOpenId, setMenuOpenId] = useState(null)

  // Modal state
  const [modalOpen, setModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState(null)
  const [saving, setSaving] = useState(false)
  const [modalError, setModalError] = useState(null)

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState(null)

  // Form state
  const [userName, setUserName] = useState('')
  const [userUsername, setUserUsername] = useState('')
  const [userPassword, setUserPassword] = useState('')
  const [userRole, setUserRole] = useState('viewer')

  // Redirect non-admins
  useEffect(() => {
    if (currentUser && currentUser.role !== 'admin') {
      navigate('/')
    }
  }, [currentUser, navigate])

  // Fetch users on mount
  useEffect(() => {
    if (currentUser?.role === 'admin') {
      loadUsers()
    }
  }, [currentUser])

  const loadUsers = async () => {
    try {
      setError(null)
      const data = await usersService.getUsers()
      setUsers(data)
    } catch (err) {
      setError(err.message || 'Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  const openAddModal = () => {
    setEditingUser(null)
    setUserName('')
    setUserUsername('')
    setUserPassword('')
    setUserRole('viewer')
    setModalError(null)
    setModalOpen(true)
  }

  const openEditModal = (user) => {
    setEditingUser(user)
    setUserName(user.name)
    setUserRole(user.role)
    setModalError(null)
    setMenuOpenId(null)
    setModalOpen(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (saving) return
    setModalError(null)
    setSaving(true)

    try {
      if (editingUser) {
        const updated = await usersService.updateUser(editingUser.id, {
          name: userName,
          role: userRole,
        })
        setUsers(users.map(u => u.id === updated.id ? updated : u))
        toast.success('User updated')
      } else {
        if (!userUsername.trim() || !userPassword) {
          setModalError('All fields are required')
          setSaving(false)
          return
        }
        const created = await usersService.createUser({
          username: userUsername,
          password: userPassword,
          name: userName,
          role: userRole,
        })
        setUsers([...users, created])
        toast.success('User created')
      }
      setModalOpen(false)
    } catch (err) {
      setModalError(err.message || 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteUser = async () => {
    if (!deleteTarget) return
    try {
      await usersService.deleteUser(deleteTarget.id)
      setUsers(users.filter(u => u.id !== deleteTarget.id))
      toast.success('User deleted')
    } catch (err) {
      toast.error(err.message || 'Failed to delete user')
    }
  }

  if (currentUser?.role !== 'admin') return null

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
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-text">Users ({users.length})</h1>
          <p className="text-text-muted mt-1">Manage who has access to this instance</p>
        </div>
        <Button onClick={openAddModal}>
          <PlusIcon />
          Add User
        </Button>
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-error/10 border border-error/20 rounded-xl text-sm text-error">
          {error}
        </div>
      )}

      <div className="bg-surface border border-border rounded-xl animate-fade-in" onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-fade-in')}>
        <div className="px-6 py-4 border-b border-border">
          <p className="text-sm text-text-muted">{users.length} user{users.length !== 1 ? 's' : ''}</p>
        </div>

        <div className="divide-y divide-border">
          {users.map((user) => (
            <div key={user.id} className="flex items-center justify-between px-6 py-4">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold bg-lavender/20 text-lavender">
                  {user.name.split(' ').map(n => n[0]).join('')}
                </div>
                <div>
                  <p className="text-sm font-medium text-text">{user.name}</p>
                  <p className="text-xs text-text-muted">@{user.username}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className={`text-xs px-2 py-1 rounded-lg ${roleColors[user.role]}`}>
                  {roleLabels[user.role]}
                </span>

                {user.id !== currentUser.id && (
                  <div className="relative">
                    <button
                      onClick={() => setMenuOpenId(menuOpenId === user.id ? null : user.id)}
                      className="p-2 rounded-lg hover:bg-hover transition-colors text-text-muted hover:text-text"
                    >
                      <DotsIcon />
                    </button>

                    {menuOpenId === user.id && (
                      <>
                        <div className="fixed inset-0" onClick={() => setMenuOpenId(null)} />
                        <div className="absolute right-0 mt-1 w-48 bg-surface border border-border rounded-xl shadow-lg overflow-hidden z-10">
                          <button
                            onClick={() => openEditModal(user)}
                            className="w-full text-left px-3 py-2 text-sm text-text hover:bg-hover transition-colors"
                          >
                            Edit user
                          </button>
                          <div className="border-t border-border">
                            <button
                              onClick={() => { setDeleteTarget(user); setMenuOpenId(null) }}
                              className="w-full text-left px-3 py-2 text-sm text-error hover:bg-error/5 transition-colors"
                            >
                              Delete user
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Add/Edit Modal */}
      <UserModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSubmit}
        editingUser={editingUser}
        userName={userName}
        setUserName={setUserName}
        userUsername={userUsername}
        setUserUsername={setUserUsername}
        userPassword={userPassword}
        setUserPassword={setUserPassword}
        userRole={userRole}
        setUserRole={setUserRole}
        saving={saving}
        error={modalError}
      />

      {/* Delete confirmation */}
      <ConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteUser}
        title="Delete user"
        message={`Are you sure you want to delete ${deleteTarget?.name}? This action cannot be undone.`}
        confirmLabel="Delete"
        danger
      />
    </Layout>
  )
}

function UserModal({ isOpen, onClose, onSubmit, editingUser, userName, setUserName, userUsername, setUserUsername, userPassword, setUserPassword, userRole, setUserRole, saving, error }) {
  const { visible, closing, onAnimationEnd } = useModalAnimation(isOpen)

  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleEscape)
      return () => document.removeEventListener('keydown', handleEscape)
    }
  }, [isOpen, onClose])

  if (!visible) return null

  return createPortal(
    <>
      <div
        className={`fixed inset-0 bg-black/50 z-50 ${closing ? 'animate-fade-out' : 'animate-fade-in'}`}
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          className={`w-full max-w-md bg-surface border border-border rounded-xl shadow-lg pointer-events-auto ${closing ? 'animate-scale-out' : 'animate-scale-in'}`}
          onAnimationEnd={onAnimationEnd}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-6 py-4 border-b border-border">
            <h2 className="text-lg font-semibold text-text">
              {editingUser ? 'Edit User' : 'Add User'}
            </h2>
          </div>

          <form onSubmit={onSubmit} className="p-6 space-y-4">
            {error && (
              <div className="px-3 py-2 bg-error/10 border border-error/20 rounded-lg text-sm text-error">
                {error}
              </div>
            )}

            {!editingUser && (
              <>
                <div>
                  <label className="block text-sm font-medium text-text mb-2">Username</label>
                  <input
                    type="text"
                    value={userUsername}
                    onChange={(e) => setUserUsername(e.target.value)}
                    placeholder="username"
                    className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-text mb-2">Password</label>
                  <input
                    type="text"
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    placeholder="Initial password"
                    className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                  />
                  <p className="text-xs text-text-muted mt-1">User will be asked to change this on first login</p>
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-text mb-2">Name</label>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Full name"
                className="w-full h-11 px-4 bg-bg border border-border rounded-xl text-sm text-text placeholder:text-text-muted focus:outline-none focus:border-lavender transition-colors"
                autoFocus={!!editingUser}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-text mb-2">Role</label>
              <div className="flex gap-2">
                {['viewer', 'editor', 'admin'].map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setUserRole(role)}
                    className={`flex-1 h-11 rounded-xl text-sm font-medium transition-colors border ${
                      userRole === role
                        ? 'bg-lavender/10 border-lavender text-lavender'
                        : 'bg-bg border-border text-text-muted hover:text-text hover:border-text-muted'
                    }`}
                  >
                    {roleLabels[role]}
                  </button>
                ))}
              </div>
              <p className="text-xs text-text-muted mt-2">
                {userRole === 'admin' && 'Full access to all features and settings'}
                {userRole === 'editor' && 'Can create and edit reports'}
                {userRole === 'viewer' && 'Can only view reports'}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-border">
              <Button variant="secondary" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editingUser ? 'Save' : 'Add User'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </>,
    document.body
  )
}

// Icons
const PlusIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
  </svg>
)

const DotsIcon = () => (
  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
)

export default Users
