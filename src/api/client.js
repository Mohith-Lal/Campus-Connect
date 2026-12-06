const API_BASE_PATH = '/api'
export const AUTH_TOKEN_KEY = 'campus-connect-token'
export const AUTH_EXPIRED_EVENT = 'campus-connect-auth-expired'
const visitorAllowedPaths = new Set([
  '/locations',
  '/locations/categories',
  '/public/events',
  '/ai/public-chat',
])
let visitorMode = false

export function setApiVisitorMode(isVisitor) {
  visitorMode = Boolean(isVisitor)
}

export function isVisitorApiPathAllowed(path, method = 'GET') {
  const pathOnly = String(path).split('?')[0]
  const apiPath = pathOnly.startsWith('/api/') ? pathOnly.slice(4) : pathOnly
  if (!visitorAllowedPaths.has(apiPath)) return false
  const normalizedMethod = String(method).toUpperCase()
  return apiPath === '/ai/public-chat'
    ? normalizedMethod === 'POST'
    : normalizedMethod === 'GET'
}

export async function apiRequest(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const headers = new Headers(options.headers)
  if (visitorMode && !isVisitorApiPathAllowed(normalizedPath, options.method)) {
    const message = import.meta.env.DEV
      ? `Visitor mode blocked a protected request: /api${normalizedPath}`
      : 'This request is unavailable in visitor mode.'
    throw new Error(message)
  }

  const token = visitorMode ? null : localStorage.getItem(AUTH_TOKEN_KEY)

  if (visitorMode) {
    headers.delete('authorization')
  } else if (token && !headers.has('authorization')) {
    headers.set('authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE_PATH}${normalizedPath}`, {
    ...options,
    headers,
  })

  if (response.status === 401 && !visitorMode) {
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
    const error = new Error(message)
    error.status = response.status
    throw error
  }

  if (response.status === 204) return null
  return response.json()
}

export function getJson(path, options = {}) {
  return apiRequest(path, options)
}
