import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { clearToken, getToken, request, setToken, UNAUTHORIZED_EVENT } from './api'
import type { AuthResponse, User } from './types'

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, name: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  setUser: (user: User | null) => void
  isOwner: boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const data = await request<{ user: User }>('/auth/me', { skipUnauthorized: true })
      setUser(data.user)
    } catch {
      clearToken()
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onUnauthorized = () => {
      setUser(null)
      navigate('/login', { replace: true })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [navigate, refresh])

  const complete = useCallback(async (data: AuthResponse) => {
    setToken(data.token)
    setUser(data.user)
    setLoading(false)
    navigate('/dashboard', { replace: true })
  }, [navigate])

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
        skipUnauthorized: true,
      })
      await complete(data)
    },
    [complete],
  )

  const register = useCallback(
    async (email: string, password: string, name: string) => {
      const data = await request<AuthResponse>('/auth/register', {
        method: 'POST',
        body: { email, password, name },
        skipUnauthorized: true,
      })
      await complete(data)
    },
    [complete],
  )

  const logout = useCallback(async () => {
    try {
      await request('/auth/logout', { method: 'POST', skipUnauthorized: true })
    } catch {
      /* local logout still succeeds */
    }
    clearToken()
    setUser(null)
    navigate('/login', { replace: true })
  }, [navigate])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
      refresh,
      setUser,
      isOwner: user?.role === 'owner' || user?.role === 'admin',
    }),
    [user, loading, login, register, logout, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
