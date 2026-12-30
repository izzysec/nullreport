import api from './api'

export async function getSections(reportId) {
  return api.get(`/reports/${reportId}/sections`)
}

export async function createSection(reportId, data) {
  return api.post(`/reports/${reportId}/sections`, data)
}

export async function updateSection(reportId, sectionId, data) {
  return api.put(`/reports/${reportId}/sections/${sectionId}`, data)
}

export async function deleteSection(reportId, sectionId) {
  return api.delete(`/reports/${reportId}/sections/${sectionId}`)
}

export async function reorderSections(reportId, order) {
  return api.put(`/reports/${reportId}/sections/reorder`, { order })
}
