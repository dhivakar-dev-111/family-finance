import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGmailStatus } from '../hooks/useGmailStatus'
import { GmailConnectionCard } from './GmailConnectionCard'
import { GmailStatusPill } from './GmailStatusPill'

vi.mock('../hooks/useGmailStatus', () => ({
  useGmailStatus: vi.fn(),
}))

const baseState = {
  loading: false,
  error: null,
  refresh: vi.fn(),
  connectGmail: vi.fn(),
  disconnectGmail: vi.fn(),
}

describe('Gmail connection UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders disconnected, connected, re-auth, and mock-mode states', () => {
    vi.mocked(useGmailStatus).mockReturnValue({
      ...baseState,
      status: {
        connected: false,
        status: 'disconnected',
        gmailEmail: null,
        lastSyncedAt: null,
        mockMode: false,
      },
    })
    const { rerender } = render(<GmailConnectionCard />)
    expect(screen.getByRole('button', { name: 'Connect Gmail' })).toBeInTheDocument()

    vi.mocked(useGmailStatus).mockReturnValue({
      ...baseState,
      status: {
        connected: true,
        status: 'connected',
        gmailEmail: 'person@example.com',
        lastSyncedAt: '2026-12-11T04:51:57Z',
        mockMode: true,
      },
    })
    rerender(<GmailConnectionCard />)
    expect(screen.getByText('person@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument()

    vi.mocked(useGmailStatus).mockReturnValue({
      ...baseState,
      status: {
        connected: false,
        status: 'reauth_required',
        gmailEmail: null,
        lastSyncedAt: null,
        mockMode: false,
      },
    })
    rerender(<GmailConnectionCard />)
    expect(screen.getByRole('button', { name: 'Reconnect Gmail' })).toBeInTheDocument()
  })

  it('shows a compact mock-mode status pill', () => {
    vi.mocked(useGmailStatus).mockReturnValue({
      ...baseState,
      status: {
        connected: false,
        status: 'disconnected',
        gmailEmail: null,
        lastSyncedAt: null,
        mockMode: true,
      },
    })
    render(<GmailStatusPill showMockMode />)
    expect(screen.getByText('Mock Emails')).toBeInTheDocument()
  })

  it('disconnects Gmail from the compact connected status pill', async () => {
    const disconnectGmail = vi.fn().mockResolvedValue(undefined)
    vi.mocked(useGmailStatus).mockReturnValue({
      ...baseState,
      status: {
        connected: true,
        status: 'connected',
        gmailEmail: 'person@example.com',
        lastSyncedAt: '2026-12-11T04:51:57Z',
        mockMode: false,
      },
      disconnectGmail,
    })

    render(<GmailStatusPill />)
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Gmail' }))

    await waitFor(() => {
      expect(disconnectGmail).toHaveBeenCalledOnce()
    })
  })
})
