import { useState } from 'react'
import { Mail } from 'lucide-react'
import { useGmailStatus } from '../hooks/useGmailStatus'

interface GmailStatusPillProps {
  showMockMode?: boolean
}

export function GmailStatusPill({ showMockMode = false }: GmailStatusPillProps) {
  const { status, loading, connectGmail, disconnectGmail } = useGmailStatus()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  async function connect() {
    setBusy(true)
    setActionError(null)
    try {
      const authUrl = await connectGmail(window.location.pathname)
      window.location.assign(authUrl)
    } catch (connectError: unknown) {
      console.error('Could not start Gmail setup.', connectError)
      setActionError(connectError instanceof Error ? connectError.message : 'Could not start Gmail setup.')
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    setBusy(true)
    setActionError(null)
    try {
      await disconnectGmail()
    } catch (disconnectError: unknown) {
      console.error('Could not disconnect Gmail.', disconnectError)
      setActionError(disconnectError instanceof Error ? disconnectError.message : 'Could not disconnect Gmail.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <span
        role="status"
        aria-label="Checking Gmail connection"
        className="inline-flex min-h-8 animate-pulse items-center gap-1 rounded-full bg-slate-100 px-2 text-[10px] text-slate-500"
      >
        Checking Gmail…
      </span>
    )
  }

  if (showMockMode && status?.mockMode) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
        <Mail aria-hidden="true" size={12} />
        Mock Emails
      </span>
    )
  }

  if (status?.status === 'connected') {
    return (
      <div className="flex flex-wrap items-center gap-1">
        <span
          role="status"
          title={status.gmailEmail ?? undefined}
          className="inline-flex max-w-44 items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800"
        >
          <Mail aria-hidden="true" size={12} />
          <span className="truncate">Gmail Connected</span>
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => void disconnect()}
          className="inline-flex min-h-8 items-center rounded-full border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-600 disabled:opacity-50"
        >
          Disconnect Gmail
        </button>
        {actionError && (
          <span role="alert" className="text-[10px] text-rose-700">
            {actionError}
          </span>
        )}
      </div>
    )
  }

  if (status?.status === 'reauth_required') {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void connect()}
        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-amber-50 px-2 text-[10px] font-semibold text-amber-800 disabled:opacity-50"
      >
        <Mail aria-hidden="true" size={12} />
        Reconnect Gmail
      </button>
    )
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void connect()}
      className="inline-flex min-h-8 items-center gap-1 rounded-full bg-slate-100 px-2 text-[10px] font-semibold text-slate-600 disabled:opacity-50"
    >
      <Mail aria-hidden="true" size={12} />
      Connect Gmail
    </button>
  )
}
