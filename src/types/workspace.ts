import type { Timestamp } from 'firebase/firestore'

export interface UserProfile {
  email: string
  displayName: string
  activeWorkspaceId: string
  createdAt?: unknown
}

export interface Workspace {
  id: string
  ownerUid: string
  name: string
  memberUids: string[]
  memberEmails: string[]
  lastAcceptedInviteCode?: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface WorkspaceInvite {
  code: string
  workspaceId: string
  workspaceName: string
  invitedEmail: string
  createdByUid: string
  createdByName: string
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED'
  expiresAt: Timestamp
  createdAt?: unknown
  acceptedByUid?: string
  respondedAt?: unknown
}
