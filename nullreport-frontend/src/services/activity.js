import api from './api'

export async function getActivity(reportId, { cursor, limit } = {}) {
  const params = new URLSearchParams()
  if (cursor) params.set('cursor', cursor)
  if (limit) params.set('limit', limit)
  const query = params.toString()
  return api.get(`/reports/${reportId}/activity${query ? `?${query}` : ''}`)
}
