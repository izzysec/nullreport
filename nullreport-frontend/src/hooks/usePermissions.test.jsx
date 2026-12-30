import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }))
import { useAuth } from '../context/AuthContext'
import { usePermissions } from './usePermissions'

const as = (user) => { useAuth.mockReturnValue({ user }); return renderHook(usePermissions).result.current }

describe('usePermissions', () => {
  it('admin can do everything', () => {
    const p = as({ id: 'u1', role: 'admin' })
    expect(p.canCreateReport).toBe(true)
    expect(p.canEditReport([{ id: 'someone-else' }])).toBe(true)
    expect(p.canDeleteReport('someone-else')).toBe(true)
    expect(p.canManageUsers).toBe(true)
  })

  it('editor can edit assigned reports and reports with no assignees', () => {
    const p = as({ id: 'u1', role: 'editor' })
    expect(p.canEditReport(null)).toBe(true)
    expect(p.canEditReport([{ id: 'u1' }])).toBe(true)
    expect(p.canEditReport([{ id: 'u2' }])).toBe(false)
    // [] denies on purpose: matches the backend, which 403s editors not in
    // the assignee list (requireReportAssignment), empty list included.
    expect(p.canEditReport([])).toBe(false)
    expect(p.canDeleteReport('u1')).toBe(true)
    expect(p.canDeleteReport('u2')).toBe(false)
    expect(p.canManageUsers).toBe(false)
  })

  it('viewer (and missing user) can only view and export', () => {
    for (const user of [{ id: 'u1', role: 'viewer' }, null]) {
      const p = as(user)
      expect(p.canCreateReport).toBe(false)
      expect(p.canEditReport(null)).toBe(false)
      expect(p.canExport).toBe(true)
    }
  })
})
