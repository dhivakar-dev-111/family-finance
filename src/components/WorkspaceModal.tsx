import { useEffect, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import {
  acceptWorkspaceInvite,
  createWorkspaceInvite,
  listSentInvites,
  renameWorkspace,
  revokeWorkspaceInvite,
  switchToPersonalWorkspace,
} from '../lib/workspaceService'
import type { WorkspaceInvite } from '../types/workspace'
import { GmailConnectionCard } from './GmailConnectionCard'

interface WorkspaceModalProps {
  open: boolean
  onClose: () => void
}

export function WorkspaceModal({ open, onClose }: WorkspaceModalProps) {
  const { user, workspace, activeWorkspaceId, refreshWorkspace } = useAuth()
  const [name, setName] = useState('')
  const [partnerEmail, setPartnerEmail] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [createdInvite, setCreatedInvite] = useState<{ invite: WorkspaceInvite; inviteUrl: string; mailtoHref: string } | null>(null)
  const [sentInvites, setSentInvites] = useState<WorkspaceInvite[]>([])
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setName(workspace?.name ?? '')
  }, [workspace])

  useEffect(() => {
    if (!open || !user) return
    let active = true
    void listSentInvites(user.uid).then((invites) => {
      if (active) setSentInvites(invites)
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load invites.')
    })
    return () => { active = false }
  }, [open, user])

  if (!open) return null

  async function rename(event: FormEvent) {
    event.preventDefault()
    if (!workspace || !activeWorkspaceId) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await renameWorkspace(activeWorkspaceId, name)
      await refreshWorkspace()
      setMessage('Workspace renamed.')
    } catch (renameError: unknown) {
      setError(renameError instanceof Error ? renameError.message : 'Could not rename workspace.')
    } finally {
      setBusy(false)
    }
  }

  async function generateInvite(event: FormEvent) {
    event.preventDefault()
    if (!workspace || !user) return
    setBusy(true)
    setError(null)
    setCreatedInvite(null)
    try {
      const result = await createWorkspaceInvite(workspace, user, partnerEmail)
      setCreatedInvite(result)
      setSentInvites(await listSentInvites(user.uid))
    } catch (inviteError: unknown) {
      setError(inviteError instanceof Error ? inviteError.message : 'Could not create invite.')
    } finally {
      setBusy(false)
    }
  }

  async function copyInvite() {
    if (!createdInvite) return
    const text = `${createdInvite.inviteUrl}\nInvite code: ${createdInvite.invite.code}`
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  async function join(event: FormEvent) {
    event.preventDefault()
    if (!user) return
    setBusy(true)
    setError(null)
    try {
      await acceptWorkspaceInvite(joinCode, user)
      await refreshWorkspace()
      setMessage('Joined shared workspace.')
      setJoinCode('')
    } catch (joinError: unknown) {
      setError(joinError instanceof Error ? joinError.message : 'Could not join workspace.')
    } finally {
      setBusy(false)
    }
  }

  async function revoke(code: string) {
    setBusy(true)
    setError(null)
    try {
      await revokeWorkspaceInvite(code)
      if (user) setSentInvites(await listSentInvites(user.uid))
    } catch (revokeError: unknown) {
      setError(revokeError instanceof Error ? revokeError.message : 'Could not revoke invite.')
    } finally {
      setBusy(false)
    }
  }

  async function switchPersonal() {
    if (!user) return
    setBusy(true)
    setError(null)
    try {
      await switchToPersonalWorkspace(user)
      await refreshWorkspace()
      setMessage('Switched to your personal workspace.')
    } catch (switchError: unknown) {
      setError(switchError instanceof Error ? switchError.message : 'Could not switch workspace.')
    } finally {
      setBusy(false)
    }
  }

  const isOwner = workspace?.ownerUid === user?.uid

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 sm:items-center sm:p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-label="Workspace settings" className="max-h-[92dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-3xl">
        <header className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Workspace</h2>
          <button type="button" aria-label="Close workspace settings" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </header>

        {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {message && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}

        <section className="mt-4 rounded-2xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Workspace details</h3>
          <form onSubmit={(event) => void rename(event)} className="mt-3 flex gap-2">
            <input value={name} disabled={!isOwner || busy} onChange={(event) => setName(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
            {isOwner && <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white">Rename</button>}
          </form>
          <p className="mt-3 text-xs font-medium text-slate-500">Members</p>
          <div className="mt-1 space-y-1">
            {workspace?.memberEmails.map((email) => <p key={email} className="text-sm text-slate-700">{email}</p>)}
          </div>
        </section>

        <GmailConnectionCard />

        {isOwner && (
          <section className="mt-3 rounded-2xl border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Invite Partner by Email</h3>
            <form onSubmit={(event) => void generateInvite(event)} className="mt-3 flex gap-2">
              <input type="email" required value={partnerEmail} onChange={(event) => setPartnerEmail(event.target.value)} placeholder="partner@example.com" className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
              <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white disabled:bg-slate-300">Generate Invite Code</button>
            </form>
            {createdInvite && (
              <div className="mt-3 rounded-xl bg-blue-50 p-3">
                <p className="text-lg font-bold tracking-widest text-blue-900">{createdInvite.invite.code}</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void copyInvite()} className="min-h-10 rounded-lg bg-white px-2 text-xs font-semibold text-blue-800">{copied ? 'Copied!' : 'Copy Invite Link & Code'}</button>
                  <a href={createdInvite.mailtoHref} className="flex min-h-10 items-center justify-center rounded-lg border border-blue-200 bg-white px-2 text-xs font-semibold text-blue-800">Send via Email</a>
                </div>
              </div>
            )}
            {sentInvites.filter((invite) => invite.status === 'PENDING').length > 0 && (
              <div className="mt-3 space-y-2">
                {sentInvites.filter((invite) => invite.status === 'PENDING').map((invite) => (
                  <div key={invite.code} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                    <div className="min-w-0"><p className="truncate text-xs text-slate-600">{invite.invitedEmail}</p><p className="text-xs font-bold text-slate-900">{invite.code}</p></div>
                    <button type="button" disabled={busy} onClick={() => void revoke(invite.code)} className="text-xs font-semibold text-rose-600">Revoke</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="mt-3 rounded-2xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Join a Shared Workspace</h3>
          <form onSubmit={(event) => void join(event)} className="mt-3 flex gap-2">
            <input value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="FIN-XXXX" className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm uppercase" />
            <button type="submit" disabled={busy || !joinCode.trim()} className="min-h-11 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white disabled:bg-slate-300">Join</button>
          </form>
        </section>

        {activeWorkspaceId && user && activeWorkspaceId !== user.uid && (
          <button type="button" disabled={busy} onClick={() => void switchPersonal()} className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 text-sm font-semibold text-slate-700">
            Switch back to my Personal Workspace
          </button>
        )}
      </section>
    </div>
  )
}
