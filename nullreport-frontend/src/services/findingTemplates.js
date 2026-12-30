import api from './api'

export async function getTemplates({ cursor, limit, category, sortBy } = {}) {
  const params = new URLSearchParams()
  if (cursor) params.set('cursor', cursor)
  if (limit) params.set('limit', String(limit))
  if (category) params.set('category', category)
  if (sortBy) params.set('sortBy', sortBy)
  const qs = params.toString()
  return api.get(`/templates/findings${qs ? `?${qs}` : ''}`)
}

export async function getCategories() {
  return api.get('/templates/findings/categories/list')
}

export async function getAllTemplates() {
  const items = []
  let cursor
  do {
    const { data, nextCursor } = await getTemplates({ cursor, limit: 100 })
    items.push(...data)
    cursor = nextCursor
  } while (cursor)
  return items
}

export async function getTemplate(id) {
  return api.get(`/templates/findings/${id}`)
}

export async function createTemplate(data) {
  return api.post('/templates/findings', data)
}

export async function updateTemplate(id, data) {
  return api.put(`/templates/findings/${id}`, data)
}

export async function deleteTemplate(id) {
  return api.delete(`/templates/findings/${id}`)
}
