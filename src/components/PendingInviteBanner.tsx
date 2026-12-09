import { useState } from 'react'
import { useAuth } from '../context/useAuth'
import { acceptWorkspaceInvite, declineWorkspaceInvite } from '../lib/workspaceService'

export function PendingInviteBanner() {
  const {
    user,
    pendingInvites,
    pendingInviteCodeFromUrl,
    clearPendingInviteCodeFromUrl,
    refreshWorkspace,
  } = useAuth()
  const [busyCode, setBusyCode] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!user) return null
  const urlInvite = pendingInviteCodeFromUrl
  const invite = pendingInvites[0]
  if (!invite && !urlInvite) return null

  async function accept(code: string) {
    setBusyCode(code)
    setError(null)
    try {
      await acceptWorkspaceInvite(code, user!)
      clearPendingInviteCodeFromUrl()
      await refreshWorkspace()
    } catch (acceptError: unknown) {
      setError(acceptError instanceof Error ? acceptError.message : 'Could not accept this invite.')
    } finally {
      setBusyCode(null)
    }
  }

  async function decline(code: string) {
    setBusyCode(code)
    setError(null)
    try {
      await declineWorkspaceInvite(code, user!)
      clearPendingInviteCodeFromUrl()
      await refreshWorkspace()
    } catch (declineError: unknown) {
      setError(declineError instanceof Error ? declineError.message : 'Could not decline this invite.')
    } finally {
      setBusyCode(null)
    }
  }

  const code = invite?.code ?? urlInvite
  const title = invite
    ? `You're invited to join ${invite.workspaceName} by ${invite.createdByName}`
    : `You're invited to join a shared workspace`

  return (
    <div className="mx-4 mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3">
      <p className="text-sm font-medium text-blue-950">{title}</p>
      {code && <p className="mt-1 text-xs font-semibold text-blue-700">Invite code: {code}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
      {code && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busyCode !== null}
            onClick={() => void accept(code)}
            className="min-h-10 flex-1 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white disabled:bg-slate-300"
          >
            {busyCode === code ? 'Joining…' : 'Accept & Join'}
          </button>
          <button
            type="button"
            disabled={busyCode !== null}
            onClick={() => void decline(code)}
            className="min-h-10 rounded-lg border border-blue-200 bg-white px-3 text-xs font-semibold text-blue-800 disabled:opacity-50"
          >
            Decline
          </button>
        </div>
      )}
    </div>
  )
}
