import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../context/useAuth'
import {
  connectGmail as connectGmailApi,
  disconnectGmail as disconnectGmailApi,
  getGmailStatus,
  setAiWorkspaceId,
} from '../lib/aiClient'
import type { GmailStatus } from '../types/ai'

export interface GmailStatusState {
  status: GmailStatus | null
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  connectGmail: (returnTo: string) => Promise<string>
  disconnectGmail: () => Promise<void>
}

export function useGmailStatus(): GmailStatusState {
  const { activeWorkspaceId } = useAuth()
  const [status, setStatus] = useState<GmailStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!activeWorkspaceId) {
      setStatus(null)
      setLoading(false)
      setError(null)
      return
    }
    setAiWorkspaceId(activeWorkspaceId)
    setLoading(true)
    setError(null)
    try {
      setStatus(await getGmailStatus())
    } catch (refreshError: unknown) {
      console.error('Gmail status request failed.', refreshError)
      setStatus(null)
      setError(refreshError instanceof Error ? refreshError.message : 'Could not load Gmail status.')
    } finally {
      setLoading(false)
    }
  }, [activeWorkspaceId])

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(timer)
  }, [refresh])

  const connectGmail = useCallback(async (returnTo: string) => {
    if (!activeWorkspaceId) throw new Error('Your workspace is still loading.')
    setAiWorkspaceId(activeWorkspaceId)
    const result = await connectGmailApi(returnTo)
    return result.authUrl
  }, [activeWorkspaceId])

  const disconnectGmail = useCallback(async () => {
    if (!activeWorkspaceId) throw new Error('Your workspace is still loading.')
    setAiWorkspaceId(activeWorkspaceId)
    await disconnectGmailApi()
    await refresh()
  }, [activeWorkspaceId, refresh])

  return { status, loading, error, refresh, connectGmail, disconnectGmail }
}
