import api from './api'

const BASE_URL = '/api'

export async function getReportTemplates() {
  return api.get('/templates/reports')
}

export async function getReportTemplate(id) {
  return api.get(`/templates/reports/${id}`)
}

export async function uploadReportTemplate(file, title, description) {
  const formData = new FormData()
  formData.append('file', file)
  if (title) formData.append('title', title)
  if (description) formData.append('description', description)

  const res = await fetch(`${BASE_URL}/templates/reports`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || 'Upload failed')
  }

  return res.json()
}

export async function updateReportTemplate(id, data) {
  return api.put(`/templates/reports/${id}`, data)
}

export async function deleteReportTemplate(id) {
  return api.delete(`/templates/reports/${id}`)
}

export async function downloadReportTemplate(id, title) {
  const res = await fetch(`${BASE_URL}/templates/reports/${id}/download`, {
    credentials: 'include',
  })

  if (!res.ok) {
    throw new Error('Download failed')
  }

  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${title}.docx`
  a.click()
  URL.revokeObjectURL(url)
}
