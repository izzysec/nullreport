import api from './api'

export async function getFindings(reportId) {
  return api.get(`/reports/${reportId}/findings`)
}

export async function createFinding(reportId, data) {
  return api.post(`/reports/${reportId}/findings`, data)
}

export async function getFinding(reportId, findingId) {
  return api.get(`/reports/${reportId}/findings/${findingId}`)
}

export async function updateFinding(reportId, findingId, data) {
  return api.put(`/reports/${reportId}/findings/${findingId}`, data)
}

export async function deleteFinding(reportId, findingId) {
  return api.delete(`/reports/${reportId}/findings/${findingId}`)
}

export async function reorderFindings(reportId, order) {
  return api.put(`/reports/${reportId}/findings/reorder`, { order })
}

export async function duplicateFinding(reportId, findingId, targetReportId) {
  return api.post(`/reports/${reportId}/findings/${findingId}/duplicate`, { targetReportId })
}
