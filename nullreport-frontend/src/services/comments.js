import api from './api'

export async function getComments(reportId) {
  return api.get(`/reports/${reportId}/comments`)
}

export async function createComment(reportId, data) {
  return api.post(`/reports/${reportId}/comments`, data)
}

export async function updateComment(reportId, commentId, data) {
  return api.put(`/reports/${reportId}/comments/${commentId}`, data)
}

export async function deleteComment(reportId, commentId) {
  return api.delete(`/reports/${reportId}/comments/${commentId}`)
}
