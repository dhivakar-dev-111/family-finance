import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { auth, googleProvider } from '../lib/firebase'
import type { AuthStatus } from './auth-types'
import { AuthContext } from './auth-context'

const allowedEmails = new Set(
  String(import.meta.env.VITE_ALLOWED_EMAILS ?? '')
    .split(',')
    .map((email: string) => email.trim().toLowerCase())
    .filter(Boolean),
)

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return typeof error.code === 'string' ? error.code : undefined
  }
  return undefined
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const deniedRef = useRef(false)

  useEffect(() => {
    return onAuthStateChanged(
      auth,
      (signedInUser) => {
        if (!signedInUser) {
          setUser(null)
          setStatus(deniedRef.current ? 'denied' : 'signedOut')
          return
        }

        const email = signedInUser.email?.trim().toLowerCase()
        if (!email || !allowedEmails.has(email)) {
          deniedRef.current = true
          setUser(null)
          setStatus('denied')
          void signOut(auth).catch((signOutError: unknown) => {
            setError(getErrorMessage(signOutError))
          })
          return
        }

        deniedRef.current = false
        setUser(signedInUser)
        setStatus('authenticated')
      },
      (authError) => {
        setError(getErrorMessage(authError))
        setUser(null)
        setStatus('signedOut')
      },
    )
  }, [])

  const signIn = useCallback(async () => {
    setError(null)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (signInError: unknown) {
      if (getErrorCode(signInError) === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider)
        } catch (redirectError: unknown) {
          setError(getErrorMessage(redirectError))
        }
        return
      }

      setError(getErrorMessage(signInError))
    }
  }, [])

  const signOutUser = useCallback(async () => {
    setError(null)
    try {
      await signOut(auth)
      deniedRef.current = false
    } catch (signOutError: unknown) {
      setError(getErrorMessage(signOutError))
    }
  }, [])

  const value = useMemo(
    () => ({ user, status, error, signIn, signOutUser }),
    [user, status, error, signIn, signOutUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
