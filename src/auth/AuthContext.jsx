import { useEffect, useState } from 'react'
import {
  apiRequest,
  AUTH_EXPIRED_EVENT,
  AUTH_TOKEN_KEY,
  setApiVisitorMode,
} from '../api/client.js'
import { AuthContext } from './context.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [visitor, setVisitor] = useState(false)
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(AUTH_TOKEN_KEY)))

  const setVisitorMode = (enabled) => {
    const nextVisitor = Boolean(enabled) && !user
    setApiVisitorMode(nextVisitor)
    setVisitor(nextVisitor)
  }

  const logout = () => {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    setApiVisitorMode(false)
    setVisitor(false)
    setUser(null)
  }

  const login = async (credentials) => {
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    localStorage.setItem(AUTH_TOKEN_KEY, result.token)
    setApiVisitorMode(false)
    setVisitor(false)
    setUser(result.user)
    return result.user
  }

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const handleAuthExpired = () => {
      localStorage.removeItem(AUTH_TOKEN_KEY)
      setApiVisitorMode(false)
      setVisitor(false)
      setUser(null)
      setLoading(false)
    }

    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
    const token = localStorage.getItem(AUTH_TOKEN_KEY)
    if (token) {
      apiRequest('/auth/me', { signal: controller.signal })
        .then((currentUser) => {
          if (active) setUser(currentUser)
        })
        .catch(() => {
          if (active) {
            localStorage.removeItem(AUTH_TOKEN_KEY)
            setApiVisitorMode(false)
            setUser(null)
          }
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }

    return () => {
      active = false
      controller.abort()
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, loading, visitor: visitor && !user, setVisitorMode, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

