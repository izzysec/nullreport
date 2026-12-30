import api from './api'

export async function search(query) {
  const q = encodeURIComponent(query)
  return api.get(`/search?q=${q}`)
}
