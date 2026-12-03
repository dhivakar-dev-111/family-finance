import { createContext } from 'react'
import type { User } from 'firebase/auth'
import type { AuthStatus } from './auth-types'

export interface AuthContextValue {
  user: User | null
  status: AuthStatus
  error: string | null
  signIn: () => Promise<void>
  signOutUser: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
