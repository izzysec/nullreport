import api from './api'

export async function login(username, password) {
  return api.post('/auth/login', { username, password })
}

export async function logout() {
  return api.post('/auth/logout', {})
}

export async function getMe() {
  return api.get('/auth/me')
}

export async function changePassword(currentPassword, newPassword) {
  return api.post('/auth/change-password', { currentPassword, newPassword })
}

export async function updateProfile(data) {
  return api.put('/auth/profile', data)
}
