import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { refreshAiWorkspace } from './aiClient'
import type { Workspace, WorkspaceInvite } from '../types/workspace'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function inviteCode(): string {
  let value = ''
  for (let index = 0; index < 8; index += 1) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return `${value.slice(0, 4)}-${value.slice(4)}`
}

function workspaceFromDoc(id: string, data: DocumentData): Workspace {
  return {
    id,
    ownerUid: String(data.ownerUid ?? ''),
    name: String(data.name ?? 'Personal Finance'),
    memberUids: Array.isArray(data.memberUids) ? data.memberUids.filter((uid): uid is string => typeof uid === 'string') : [],
    memberEmails: Array.isArray(data.memberEmails) ? data.memberEmails.filter((email): email is string => typeof email === 'string') : [],
    lastAcceptedInviteCode: typeof data.lastAcceptedInviteCode === 'string' ? data.lastAcceptedInviteCode : undefined,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

function inviteFromDoc(code: string, data: DocumentData): WorkspaceInvite {
  return {
    code,
    workspaceId: String(data.workspaceId ?? ''),
    workspaceName: String(data.workspaceName ?? 'Shared Workspace'),
    invitedEmail: String(data.invitedEmail ?? '').toLowerCase(),
    createdByUid: String(data.createdByUid ?? ''),
    createdByName: String(data.createdByName ?? 'A family member'),
    status: data.status,
    expiresAt: data.expiresAt as Timestamp,
    createdAt: data.createdAt,
    acceptedByUid: typeof data.acceptedByUid === 'string' ? data.acceptedByUid : undefined,
    respondedAt: data.respondedAt,
  }
}

export async function bootstrapUserWorkspace(user: User): Promise<{ workspace: Workspace; activeWorkspaceId: string }> {
  const email = (user.email ?? '').trim().toLowerCase()
  if (!email) throw new Error('Google account email is unavailable.')
  const userRef = doc(db, 'users', user.uid)
  const userSnapshot = await getDoc(userRef)
  let activeWorkspaceId = user.uid

  if (!userSnapshot.exists()) {
    const displayName = user.displayName?.trim() || email.split('@')[0]
    const firstName = displayName.split(/\s+/)[0] || 'Personal'
    const workspaceRef = doc(db, 'workspaces', user.uid)
    const workspaceSnapshot = await getDoc(workspaceRef)
    const batch = writeBatch(db)
    batch.set(userRef, {
      email,
      displayName,
      activeWorkspaceId: user.uid,
      createdAt: serverTimestamp(),
    })
    if (!workspaceSnapshot.exists()) {
      batch.set(workspaceRef, {
        ownerUid: user.uid,
        name: `${firstName}'s Finance`,
        memberUids: [user.uid],
        memberEmails: [email],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      const starterCategories: Array<{ id: string; name: string; type: 'expense' | 'income'; icon: string; sortOrder: number }> = [
        { id: 'groceries', name: 'Groceries', type: 'expense', icon: 'ShoppingBasket', sortOrder: 0 },
        { id: 'dining', name: 'Dining Out', type: 'expense', icon: 'Utensils', sortOrder: 1 },
        { id: 'fuel', name: 'Fuel & Commute', type: 'expense', icon: 'Car', sortOrder: 2 },
        { id: 'bills', name: 'Bills & Utilities', type: 'expense', icon: 'IndianRupee', sortOrder: 3 },
        { id: 'rent', name: 'Rent', type: 'expense', icon: 'Home', sortOrder: 4 },
        { id: 'shopping', name: 'Shopping', type: 'expense', icon: 'ShoppingBag', sortOrder: 5 },
        { id: 'health', name: 'Health & Fitness', type: 'expense', icon: 'Heart', sortOrder: 6 },
        { id: 'misc', name: 'Misc', type: 'expense', icon: 'MoreHorizontal', sortOrder: 7 },
        { id: 'salary', name: 'Salary', type: 'income', icon: 'Briefcase', sortOrder: 8 },
        { id: 'other_income', name: 'Other Income', type: 'income', icon: 'CircleDollarSign', sortOrder: 9 },
      ]
      for (const category of starterCategories) {
        batch.set(doc(db, 'workspaces', user.uid, 'categories', category.id), {
          name: category.name,
          type: category.type,
          color: 'slate',
          icon: category.icon,
          monthlyLimitPaise: 0,
          sortOrder: category.sortOrder,
          active: true,
          isActive: true,
        })
      }
    }
    await batch.commit()
  } else {
    const profileWorkspaceId = String(userSnapshot.data()?.activeWorkspaceId ?? '')
    if (profileWorkspaceId) activeWorkspaceId = profileWorkspaceId
  }

  const fallbackRef = doc(db, 'workspaces', activeWorkspaceId)
  let workspaceSnapshot = await getDoc(fallbackRef)
  if (!workspaceSnapshot.exists()) {
    activeWorkspaceId = user.uid
    workspaceSnapshot = await getDoc(doc(db, 'workspaces', user.uid))
  }
  if (!workspaceSnapshot.exists()) {
    throw new Error('Your workspace could not be loaded.')
  }
  return { workspace: workspaceFromDoc(activeWorkspaceId, workspaceSnapshot.data()), activeWorkspaceId }
}

export async function refreshWorkspaceProfile(user: User): Promise<{ workspace: Workspace; activeWorkspaceId: string }> {
  return bootstrapUserWorkspace(user)
}

export async function createWorkspaceInvite(
  workspace: Workspace,
  currentUser: User,
  rawPartnerEmail: string,
): Promise<{ invite: WorkspaceInvite; inviteUrl: string; mailtoHref: string }> {
  const partnerEmail = rawPartnerEmail.trim().toLowerCase()
  const currentEmail = (currentUser.email ?? '').trim().toLowerCase()
  if (!partnerEmail || !partnerEmail.includes('@')) throw new Error('Enter a valid partner email.')
  if (partnerEmail === currentEmail) throw new Error('You cannot invite your own email.')
  if (workspace.memberEmails.map((email) => email.toLowerCase()).includes(partnerEmail)) {
    throw new Error('That person is already a workspace member.')
  }
  let code = inviteCode()
  for (;;) {
    const existing = await getDoc(doc(db, 'workspace_invites', code))
    if (!existing.exists()) break
    code = inviteCode()
  }
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  const invite: WorkspaceInvite = {
    code,
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    invitedEmail: partnerEmail,
    createdByUid: currentUser.uid,
    createdByName: currentUser.displayName?.trim() || currentEmail,
    status: 'PENDING',
    expiresAt,
  }
  await writeBatch(db).set(doc(db, 'workspace_invites', code), {
    ...invite,
    createdAt: serverTimestamp(),
  }).commit()
  const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(code)}`
  const subject = encodeURIComponent(`Join ${workspace.name} in Family Finance`)
  const body = encodeURIComponent(
    `Hi,\n\nJoin ${workspace.name} using this link:\n${inviteUrl}\n\nInvite code: ${code}\n\nSign in with ${partnerEmail} to accept.`,
  )
  return { invite, inviteUrl, mailtoHref: `mailto:${partnerEmail}?subject=${subject}&body=${body}` }
}

export async function listSentInvites(uid: string): Promise<WorkspaceInvite[]> {
  const snapshot = await getDocs(query(collection(db, 'workspace_invites'), where('createdByUid', '==', uid)))
  const invites = snapshot.docs.map((inviteDoc) => inviteFromDoc(inviteDoc.id, inviteDoc.data()))
  return invites.sort((left, right) => {
    const leftMillis = typeof left.createdAt === 'object' && left.createdAt !== null && 'toMillis' in left.createdAt
      ? (left.createdAt as Timestamp).toMillis()
      : 0
    const rightMillis = typeof right.createdAt === 'object' && right.createdAt !== null && 'toMillis' in right.createdAt
      ? (right.createdAt as Timestamp).toMillis()
      : 0
    return rightMillis - leftMillis
  })
}

export async function revokeWorkspaceInvite(code: string): Promise<void> {
  await updateDoc(doc(db, 'workspace_invites', code), {
    status: 'REVOKED',
    respondedAt: serverTimestamp(),
  })
}

export async function listPendingInvitesForEmail(email: string): Promise<WorkspaceInvite[]> {
  const normalizedEmail = email.trim().toLowerCase()
  const snapshot = await getDocs(query(
    collection(db, 'workspace_invites'),
    where('invitedEmail', '==', normalizedEmail),
  ))
  const now = Timestamp.now()
  return snapshot.docs
    .map((inviteDoc) => inviteFromDoc(inviteDoc.id, inviteDoc.data()))
    .filter((invite) => invite.status === 'PENDING' && invite.expiresAt.toMillis() > now.toMillis())
}

export async function acceptWorkspaceInvite(rawCode: string, currentUser: User): Promise<void> {
  const code = rawCode.trim().toUpperCase()
  const inviteRef = doc(db, 'workspace_invites', code)
  const inviteSnapshot = await getDoc(inviteRef)
  if (!inviteSnapshot.exists()) throw new Error('Invite code not found.')
  const invite = inviteFromDoc(code, inviteSnapshot.data())
  if (invite.status !== 'PENDING') throw new Error('This invite is no longer pending.')
  if (invite.expiresAt.toMillis() <= Date.now()) throw new Error('This invite has expired.')
  const email = (currentUser.email ?? '').trim().toLowerCase()
  if (invite.invitedEmail !== email) {
    throw new Error(`This invite was sent to ${invite.invitedEmail}. Sign in with that Google account.`)
  }
  const workspaceRef = doc(db, 'workspaces', invite.workspaceId)
  const workspaceSnapshot = await getDoc(workspaceRef)
  if (!workspaceSnapshot.exists()) throw new Error('The shared workspace no longer exists.')
  if ((workspaceSnapshot.data()?.memberUids as string[] | undefined)?.includes(currentUser.uid)) {
    await updateDoc(doc(db, 'users', currentUser.uid), { activeWorkspaceId: invite.workspaceId })
    void refreshAiWorkspace()
    return
  }
  const batch = writeBatch(db)
  batch.update(inviteRef, {
    status: 'ACCEPTED',
    acceptedByUid: currentUser.uid,
    respondedAt: serverTimestamp(),
  })
  batch.update(workspaceRef, {
    memberUids: arrayUnion(currentUser.uid),
    memberEmails: arrayUnion(email),
    lastAcceptedInviteCode: code,
    updatedAt: serverTimestamp(),
  })
  batch.update(doc(db, 'users', currentUser.uid), { activeWorkspaceId: invite.workspaceId })
  await batch.commit()
  void refreshAiWorkspace()
}

export async function declineWorkspaceInvite(code: string, currentUser: User): Promise<void> {
  await updateDoc(doc(db, 'workspace_invites', code), {
    status: 'DECLINED',
    acceptedByUid: currentUser.uid,
    respondedAt: serverTimestamp(),
  })
}

export async function switchToPersonalWorkspace(currentUser: User): Promise<void> {
  await updateDoc(doc(db, 'users', currentUser.uid), { activeWorkspaceId: currentUser.uid })
  void refreshAiWorkspace()
}

export async function renameWorkspace(workspaceId: string, newName: string): Promise<void> {
  const name = newName.trim()
  if (!name) throw new Error('Workspace name cannot be empty.')
  await updateDoc(doc(db, 'workspaces', workspaceId), {
    name,
    updatedAt: serverTimestamp(),
  })
}
