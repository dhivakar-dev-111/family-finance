import { createContext } from 'react'
import type { User } from 'firebase/auth'
import type { AuthStatus } from './auth-types'
import type { Workspace, WorkspaceInvite } from '../types/workspace'

export interface AuthContextValue {
  user: User | null
  status: AuthStatus
  error: string | null
  workspace: Workspace | null
  activeWorkspaceId: string | null
  memberCount: number
  workspaceLoading: boolean
  pendingInvites: WorkspaceInvite[]
  pendingInviteCodeFromUrl: string | null
  signIn: () => Promise<void>
  signOutUser: () => Promise<void>
  refreshWorkspace: () => Promise<void>
  clearPendingInviteCodeFromUrl: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
