import api from './api'

export async function generate(data) {
  return api.post('/ai/generate', data)
}

export async function fetchModels() {
  return api.get('/ai/models')
}
