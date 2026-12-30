import api, { ApiError } from './api'

export async function getReports({ cursor, limit, status, client, sortBy } = {}) {
  const params = new URLSearchParams()
  if (cursor) params.set('cursor', cursor)
  if (limit) params.set('limit', String(limit))
  if (status) params.set('status', status)
  if (client) params.set('client', client)
  if (sortBy) params.set('sortBy', sortBy)
  const qs = params.toString()
  return api.get(`/reports${qs ? `?${qs}` : ''}`)
}

export async function getClients() {
  return api.get('/reports/clients')
}

export async function renameClient(from, to) {
  return api.post('/reports/clients/rename', { from, to })
}

export async function deleteClient(name) {
  return api.post('/reports/clients/delete', { name })
}

export async function getAllReports() {
  const items = []
  let cursor
  do {
    const { data, nextCursor } = await getReports({ cursor, limit: 100 })
    items.push(...data)
    cursor = nextCursor
  } while (cursor)
  return items
}

export async function getReport(id) {
  return api.get(`/reports/${id}`)
}

export async function createReport(title, client, templateId) {
  return api.post('/reports', { title, client, templateId })
}

export async function updateReport(id, data) {
  return api.put(`/reports/${id}`, data)
}

export async function deleteReport(id) {
  return api.delete(`/reports/${id}`)
}

export async function updateReportAssignees(id, assigneeIds) {
  return api.put(`/reports/${id}/assignees`, { assigneeIds })
}

export async function exportReportDocx(reportId, templateId) {
  const params = templateId ? `?templateId=${templateId}` : ''
  const res = await fetch(`/api/reports/${reportId}/export${params}`, {
    credentials: 'include',
  })
  if (!res.ok) {
    // Mirror the shared client: a stale session redirects to /login rather than
    // surfacing a confusing "Export failed" toast on the editor.
    if (res.status === 401) {
      window.location.href = '/login'
      throw new ApiError('Session expired', 401)
    }
    const data = await res.json().catch(() => ({}))
    throw new ApiError(data.error || 'Export failed', res.status)
  }
  return res.blob()
}
