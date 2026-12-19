import { createContext } from 'react'

export interface AuthUser {
  id: string
  userName: string
  email: string
  image: string
  role: 'user' | 'admin'
}

export interface AuthContextValue {
  user: AuthUser | null
  token: string | null
  signIn: (email: string, password: string) => Promise<AuthUser>
  signOut: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
