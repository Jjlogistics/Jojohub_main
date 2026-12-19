import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiBase } from '../lib/api'
import { AuthContext, type AuthUser } from './authContext'

const TOKEN_KEY = 'morrow-access-token'
const ADMIN_TOKEN_KEY = 'morrow-admin-token'

interface LoginResponse {
  token: string
  data: AuthUser
  message?: string
}

interface ProfileResponse {
  data: AuthUser
}

function readToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch (error) {
    console.error('Unable to access the current sign-in session.', error)
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(readToken)
  const [user, setUser] = useState<AuthUser | null>(null)

  const signOut = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY)
    sessionStorage.removeItem(ADMIN_TOKEN_KEY)
    setToken(null)
    setUser(null)
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await fetch(`${apiBase}/user/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
    })
    const result = await response.json() as LoginResponse
    if (!response.ok) throw new Error(result.message || 'Unable to sign in.')
    if (!result.token || !result.data?.id || !result.data.role) {
      throw new Error('The server returned an invalid sign-in response.')
    }

    sessionStorage.setItem(TOKEN_KEY, result.token)
    if (result.data.role === 'admin') sessionStorage.setItem(ADMIN_TOKEN_KEY, result.token)
    else sessionStorage.removeItem(ADMIN_TOKEN_KEY)
    setToken(result.token)
    setUser(result.data)
    return result.data
  }, [])

  useEffect(() => {
    if (!token) return
    let active = true
    fetch(`${apiBase}/user/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(async (response) => {
      const result = await response.json() as ProfileResponse & { message?: string }
      if (!response.ok || !result.data) {
        throw new Error(result.message || 'Your sign-in session has expired.')
      }
      if (active) {
        setUser(result.data)
        if (result.data.role === 'admin') sessionStorage.setItem(ADMIN_TOKEN_KEY, token)
        else sessionStorage.removeItem(ADMIN_TOKEN_KEY)
      }
    }).catch((error: unknown) => {
      if (!active) return
      console.warn('Unable to restore the previous sign-in session.', error)
      signOut()
    })
    return () => { active = false }
  }, [signOut, token])

  const value = useMemo(() => ({ user, token, signIn, signOut }), [user, token, signIn, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
