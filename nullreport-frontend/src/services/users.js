import api from './api'

export async function getUsers() {
  return api.get('/users')
}

export async function createUser(data) {
  return api.post('/users', data)
}

export async function updateUser(id, data) {
  return api.put(`/users/${id}`, data)
}

export async function deleteUser(id) {
  return api.delete(`/users/${id}`)
}

export async function getAssignableUsers() {
  return api.get('/users/assignable')
}
