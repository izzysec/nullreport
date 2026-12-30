const BASE_URL = '/api'

class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function request(path, options = {}) {
  const { body, ...rest } = options

  const config = {
    credentials: 'include',
    ...rest,
  }

  if (body) {
    config.headers = { 'Content-Type': 'application/json' }
    config.body = JSON.stringify(body)
  }

  const res = await fetch(`${BASE_URL}${path}`, config)

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    // Session expired or unauthorized — redirect to login
    if (res.status === 401 && !path.startsWith('/auth/')) {
      window.location.href = '/login'
      throw new ApiError(data.error || 'Session expired', 401)
    }
    throw new ApiError(data.error || 'Something went wrong', res.status)
  }

  return res.json()
}

export { ApiError }

export default {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  delete: (path) => request(path, { method: 'DELETE' }),
}
