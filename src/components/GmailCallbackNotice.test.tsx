import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../context/useAuth'
import { getGmailStatus, setAiWorkspaceId } from '../lib/aiClient'
import { GmailCallbackNotice } from './GmailCallbackNotice'

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
}))

vi.mock('../lib/aiClient', () => ({
  getGmailStatus: vi.fn(),
  setAiWorkspaceId: vi.fn(),
}))

describe('GmailCallbackNotice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue({
      activeWorkspaceId: 'workspace-1',
    } as ReturnType<typeof useAuth>)
  })

  it('shows success feedback, refreshes status, and cleans the URL', async () => {
    window.history.replaceState({}, '', '/?gmail=connected')
    render(<GmailCallbackNotice />)

    expect(screen.getByRole('status')).toHaveTextContent('Gmail connected successfully')
    await waitFor(() => expect(getGmailStatus).toHaveBeenCalled())
    expect(setAiWorkspaceId).toHaveBeenCalledWith('workspace-1')
    expect(window.location.search).toBe('')
  })

  it('shows an error reason and cleans the URL', () => {
    window.history.replaceState({}, '', '/?gmail=error&reason=access_denied')
    render(<GmailCallbackNotice />)

    expect(screen.getByRole('alert')).toHaveTextContent('Gmail connection failed: access_denied')
    expect(window.location.search).toBe('')
  })
})
