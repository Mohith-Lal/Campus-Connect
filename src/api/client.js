const API_BASE_PATH = '/api'
export const AUTH_TOKEN_KEY = 'campus-connect-token'
export const AUTH_EXPIRED_EVENT = 'campus-connect-auth-expired'

export async function apiRequest(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const headers = new Headers(options.headers)
  const token = localStorage.getItem(AUTH_TOKEN_KEY)

  if (token && !headers.has('authorization')) {
    headers.set('authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE_PATH}${normalizedPath}`, {
    ...options,
    headers,
  })

  if (response.status === 401) {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`
    try {
      const body = await response.json()
      if (typeof body.error === 'string') message = body.error
    } catch {
      // Keep the status-based message when the response has no JSON body.
    }
    throw new Error(message)
  }

  if (response.status === 204) return null
  return response.json()
}

export function getJson(path, options = {}) {
  return apiRequest(path, options)
}
