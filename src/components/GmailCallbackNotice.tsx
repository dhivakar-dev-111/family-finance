import { useEffect, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { getGmailStatus, setAiWorkspaceId } from '../lib/aiClient'

interface CallbackNotice {
  message: string
  error: boolean
}

function getCallbackNotice(): CallbackNotice | null {
  const params = new URLSearchParams(window.location.search)
  const gmail = params.get('gmail')
  if (gmail === 'connected') {
    return { message: 'Gmail connected successfully', error: false }
  }
  if (gmail === 'error') {
    const reason = params.get('reason')
    return {
      message: reason ? `Gmail connection failed: ${reason}` : 'Gmail connection failed',
      error: true,
    }
  }
  return null
}

export function GmailCallbackNotice() {
  const { activeWorkspaceId } = useAuth()
  const [notice] = useState(getCallbackNotice)

  useEffect(() => {
    if (!notice) return
    const url = new URL(window.location.href)
    url.searchParams.delete('gmail')
    url.searchParams.delete('reason')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    if (activeWorkspaceId) {
      setAiWorkspaceId(activeWorkspaceId)
      void getGmailStatus()
    }
  }, [activeWorkspaceId, notice])

  if (!notice) return null
  return (
    <p
      role={notice.error ? 'alert' : 'status'}
      className={`fixed bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium shadow-lg ${
        notice.error ? 'bg-rose-700 text-white' : 'bg-slate-900 text-white'
      }`}
    >
      {notice.message}
    </p>
  )
}
