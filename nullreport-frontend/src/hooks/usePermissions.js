import { useAuth } from '../context/AuthContext'

export function usePermissions() {
  const { user } = useAuth()
  const role = user?.role || 'viewer'

  return {
    canCreateReport: role === 'admin' || role === 'editor',
    canEditReport: (assignees) => {
      if (role === 'admin') return true
      if (role === 'editor') {
        if (!assignees) return true // fallback to role-based if no assignees passed
        return assignees.some(a => a.id === user?.id)
      }
      return false
    },
    canManageAssignees: (assignees) => {
      if (role === 'admin') return true
      if (role === 'editor') {
        if (!assignees) return false
        return assignees.some(a => a.id === user?.id)
      }
      return false
    },
    canDeleteReport: (createdBy) => {
      if (role === 'admin') return true
      if (role === 'editor') return createdBy === user?.id
      return false
    },
    canExport: true,
    canManageUsers: role === 'admin',
    canManageReportTemplates: role === 'admin',
    canCreateFindingTemplate: role === 'admin' || role === 'editor',
    canEditFindingTemplate: (createdBy) => {
      if (role === 'admin') return true
      if (role === 'editor') return createdBy === user?.id
      return false
    },
    canEditDefaultSettings: role === 'admin',
  }
}
