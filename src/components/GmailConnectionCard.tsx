import { useState } from 'react'
import { Mail, RefreshCw } from 'lucide-react'
import { useGmailStatus } from '../hooks/useGmailStatus'

const ENABLE_AI_DEV_TOOLS = import.meta.env.VITE_ENABLE_AI_DEV_TOOLS === 'true'

function formatSyncTime(value: string | null): string {
  if (!value) return 'Never synced'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Sync time unavailable'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function GmailConnectionCard() {
  const {
    status,
    loading,
    error,
    refresh,
    connectGmail,
    disconnectGmail,
  } = useGmailStatus()
  const [busy, setBusy] = useState(false)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  async function connect() {
    setBusy(true)
    setActionError(null)
    try {
      const authUrl = await connectGmail(window.location.pathname)
      window.location.assign(authUrl)
    } catch (connectError: unknown) {
      setActionError(connectError instanceof Error ? connectError.message : 'Could not start Gmail setup.')
      setBusy(false)
    }
  }

  async function disconnect() {
    setBusy(true)
    setActionError(null)
    try {
      await disconnectGmail()
      setConfirmDisconnect(false)
    } catch (disconnectError: unknown) {
      setActionError(disconnectError instanceof Error ? disconnectError.message : 'Could not disconnect Gmail.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="gmail-settings-title" className="mt-3 rounded-2xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="gmail-settings-title" className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Mail aria-hidden="true" size={17} className="text-blue-700" />
            Gmail transaction scanning
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Connect Gmail with read-only access so Finance AI can scan recent transaction emails.
          </p>
        </div>
        {ENABLE_AI_DEV_TOOLS && status?.mockMode && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
            Mock Emails
          </span>
        )}
      </div>

      {ENABLE_AI_DEV_TOOLS && status?.mockMode && (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          Mock emails are enabled on the backend. You can still connect or disconnect Gmail.
        </p>
      )}

      {loading && <p role="status" className="mt-3 text-xs text-slate-500">Checking Gmail connection…</p>}
      {!loading && status?.status === 'disconnected' && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <p className="text-xs text-slate-600">Gmail is not connected for this workspace.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void connect()}
            className="mt-3 min-h-11 w-full rounded-xl bg-blue-700 px-3 text-xs font-semibold text-white disabled:bg-slate-300"
          >
            Connect Gmail
          </button>
        </div>
      )}
      {!loading && status?.status === 'connected' && (
        <div className="mt-3 rounded-xl bg-emerald-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-800">
              Connected
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void refresh()}
              aria-label="Refresh Gmail status"
              className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-100"
            >
              <RefreshCw aria-hidden="true" size={15} />
            </button>
          </div>
          <p className="mt-2 break-all text-sm font-semibold text-emerald-900">{status.gmailEmail}</p>
          <p className="mt-1 text-[11px] text-emerald-700">Last synced: {formatSyncTime(status.lastSyncedAt)}</p>
          {confirmDisconnect ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void disconnect()}
                className="min-h-10 rounded-lg bg-rose-700 px-2 text-xs font-semibold text-white disabled:bg-slate-300"
              >
                Confirm Disconnect
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDisconnect(false)}
                className="min-h-10 rounded-lg border border-emerald-200 bg-white px-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDisconnect(true)}
              className="mt-3 min-h-10 w-full rounded-lg border border-emerald-200 bg-white px-3 text-xs font-semibold text-emerald-800"
            >
              Disconnect
            </button>
          )}
        </div>
      )}
      {!loading && status?.status === 'reauth_required' && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-900">Gmail authorization needs to be renewed.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void connect()}
            className="mt-3 min-h-11 w-full rounded-xl bg-amber-600 px-3 text-xs font-semibold text-white disabled:bg-slate-300"
          >
            Reconnect Gmail
          </button>
        </div>
      )}

      {(error || actionError) && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {actionError ?? error}
        </p>
      )}
    </section>
  )
}
