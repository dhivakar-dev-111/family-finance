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
import type { Workspace, WorkspaceInvite } from '../types/workspace'
import {
  bootstrapUserWorkspace,
  listPendingInvitesForEmail,
  refreshWorkspaceProfile,
} from '../lib/workspaceService'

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
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null)
  const [memberCount, setMemberCount] = useState(0)
  const [workspaceLoading, setWorkspaceLoading] = useState(false)
  const [pendingInvites, setPendingInvites] = useState<WorkspaceInvite[]>([])
  const [pendingInviteCodeFromUrl, setPendingInviteCodeFromUrl] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('invite')?.trim().toUpperCase()
    if (!code) return sessionStorage.getItem('pending_invite_code')
    sessionStorage.setItem('pending_invite_code', code)
    params.delete('invite')
    const nextUrl = `${window.location.pathname}${params.toString() ? `?${params}` : ''}${window.location.hash}`
    window.history.replaceState({}, '', nextUrl)
    return code
  })

  const deniedRef = useRef(false)

  useEffect(() => {
    return onAuthStateChanged(
      auth,
      (signedInUser) => {
        if (!signedInUser) {
          setUser(null)
          setWorkspace(null)
          setActiveWorkspaceId(null)
          setMemberCount(0)
          setPendingInvites([])
          setWorkspaceLoading(false)
          setStatus(deniedRef.current ? 'denied' : 'signedOut')
          return
        }
        deniedRef.current = false
        setUser(signedInUser)
        setStatus('authenticated')
        setWorkspaceLoading(true)
        void bootstrapUserWorkspace(signedInUser)
          .then(async (result) => {
            setWorkspace(result.workspace)
            setActiveWorkspaceId(result.activeWorkspaceId)
            setMemberCount(result.workspace.memberUids.length)
            const email = signedInUser.email?.trim().toLowerCase()
            setPendingInvites(email ? await listPendingInvitesForEmail(email) : [])
          })
          .catch((workspaceError: unknown) => {
            setError(getErrorMessage(workspaceError))
          })
          .finally(() => setWorkspaceLoading(false))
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

  const refreshWorkspace = useCallback(async () => {
    if (!user) return
    setWorkspaceLoading(true)
    try {
      const result = await refreshWorkspaceProfile(user)
      setWorkspace(result.workspace)
      setActiveWorkspaceId(result.activeWorkspaceId)
      setMemberCount(result.workspace.memberUids.length)
      const email = user.email?.trim().toLowerCase()
      setPendingInvites(email ? await listPendingInvitesForEmail(email) : [])
    } catch (workspaceError: unknown) {
      setError(getErrorMessage(workspaceError))
    } finally {
      setWorkspaceLoading(false)
    }
  }, [user])

  const clearPendingInviteCodeFromUrl = useCallback(() => {
    sessionStorage.removeItem('pending_invite_code')
    setPendingInviteCodeFromUrl(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      status,
      error,
      workspace,
      activeWorkspaceId,
      memberCount,
      workspaceLoading,
      pendingInvites,
      pendingInviteCodeFromUrl,
      signIn,
      signOutUser,
      refreshWorkspace,
      clearPendingInviteCodeFromUrl,
    }),
    [
      user,
      status,
      error,
      workspace,
      activeWorkspaceId,
      memberCount,
      workspaceLoading,
      pendingInvites,
      pendingInviteCodeFromUrl,
      signIn,
      signOutUser,
      refreshWorkspace,
      clearPendingInviteCodeFromUrl,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
