import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGmailStatus } from '../hooks/useGmailStatus'

const mocks = vi.hoisted(() => ({
  askFinanceAi: vi.fn(),
  sendAiChat: vi.fn(),
}))

vi.mock('../lib/aiClient', () => ({
  AiClientError: class AiClientError extends Error {
    readonly kind = 'request'
  },
  askFinanceAi: mocks.askFinanceAi,
  sendAiChat: mocks.sendAiChat,
  isAiClientConfigured: true,
  parseExpenseText: vi.fn(),
}))

vi.mock('../hooks/useGmailStatus', () => ({
  useGmailStatus: vi.fn(),
}))

vi.mock('./ExpenseDraftCard', () => ({
  ExpenseDraftCard: () => null,
}))

describe('AiAssistantDrawer protocol controls', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    mocks.askFinanceAi.mockResolvedValue({
      reply: 'Answer',
      generatedAt: '2026-12-11T04:51:57Z',
    })
    mocks.sendAiChat.mockResolvedValue({
      reply: 'Email scan complete.',
      generatedAt: '2026-12-11T04:51:57Z',
    })
    vi.mocked(useGmailStatus).mockReturnValue({
      status: {
        connected: false,
        status: 'disconnected',
        gmailEmail: null,
        lastSyncedAt: null,
        mockMode: false,
      },
      loading: false,
      error: null,
      refresh: vi.fn(),
      connectGmail: vi.fn(),
      disconnectGmail: vi.fn(),
    })
  })

  async function loadDrawer(devTools: boolean) {
    vi.stubEnv('VITE_ENABLE_AI_DEV_TOOLS', String(devTools))
    vi.resetModules()
    return (await import('./AIAssistantDrawer')).AiAssistantDrawer
  }

  it('shows developer controls and persists UTCP with dry run', async () => {
    const AiAssistantDrawer = await loadDrawer(true)
    render(
      <AiAssistantDrawer
        categories={[]}
        selectedMonth="2026-12"
        user={{ email: 'person@example.com', displayName: 'Person' }}
        activeWorkspaceId="workspace-1"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Finance AI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Email Sync' }))
    fireEvent.click(screen.getByRole('radio', { name: 'UTCP' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Dry Run' }))

    expect(localStorage.getItem('finance_ai_protocol_mode')).toBe('utcp')
    expect(localStorage.getItem('finance_ai_dry_run')).toBe('true')
    expect(screen.getByRole('switch', { name: 'Dry Run' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Dry Run Active — no expenses will be saved')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Ask to scan transaction emails'), {
      target: { value: 'Scan recent emails' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send email sync request' }))

    await waitFor(() => {
      expect(mocks.sendAiChat).toHaveBeenCalledWith(
        'Scan recent emails',
        'utcp',
        true,
        'workspace-1',
        expect.any(AbortSignal),
      )
    })
  })

  it('hides developer controls and sends production-safe defaults', async () => {
    mocks.sendAiChat.mockResolvedValue({
      reply: 'Email scan complete.',
      generatedAt: '2026-12-11T04:51:57Z',
      telemetry: {
        protocol: 'mcp',
        dryRun: false,
        discovery: {
          protocol: 'mcp',
          durationMs: 42,
          toolCount: 2,
          estimatedSchemaTokens: 1400,
        },
        toolCalls: [],
        totalToolDurationMs: 0,
      },
    })
    const AiAssistantDrawer = await loadDrawer(false)
    render(
      <AiAssistantDrawer
        categories={[]}
        selectedMonth="2026-12"
        user={{ email: 'person@example.com', displayName: 'Person' }}
        activeWorkspaceId="workspace-1"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Finance AI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Email Sync' }))

    expect(screen.queryByRole('radio', { name: 'UTCP' })).not.toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'Dry Run' })).not.toBeInTheDocument()
    expect(screen.queryByText('Dry Run Active — no expenses will be saved')).not.toBeInTheDocument()
    expect(screen.queryByText('Discovery: 42ms')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect Gmail' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Sync transaction emails' }))

    await waitFor(() => {
      expect(mocks.sendAiChat).toHaveBeenCalledWith(
        'Scan my recent transaction emails from the last 48 hours and log any new expenses.',
        'utcp',
        false,
        'workspace-1',
        expect.any(AbortSignal),
      )
    })
  })

  it('shows the real Gmail connection state when mock mode is enabled in production', async () => {
    vi.mocked(useGmailStatus).mockReturnValue({
      status: {
        connected: false,
        status: 'disconnected',
        gmailEmail: null,
        lastSyncedAt: null,
        mockMode: true,
      },
      loading: false,
      error: null,
      refresh: vi.fn(),
      connectGmail: vi.fn(),
      disconnectGmail: vi.fn(),
    })
    const AiAssistantDrawer = await loadDrawer(false)
    render(
      <AiAssistantDrawer
        categories={[]}
        selectedMonth="2026-12"
        user={{ email: 'person@example.com', displayName: 'Person' }}
        activeWorkspaceId="workspace-1"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Finance AI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Email Sync' }))

    expect(screen.getByRole('button', { name: 'Connect Gmail' })).toBeInTheDocument()
    expect(screen.queryByText('Mock Emails')).not.toBeInTheDocument()
  })

  it('shows Connect Gmail when the production status request fails', async () => {
    vi.mocked(useGmailStatus).mockReturnValue({
      status: null,
      loading: false,
      error: 'Gmail status request failed.',
      refresh: vi.fn(),
      connectGmail: vi.fn(),
      disconnectGmail: vi.fn(),
    })
    const AiAssistantDrawer = await loadDrawer(false)
    render(
      <AiAssistantDrawer
        categories={[]}
        selectedMonth="2026-12"
        user={{ email: 'person@example.com', displayName: 'Person' }}
        activeWorkspaceId="workspace-1"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Finance AI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Email Sync' }))

    expect(screen.getByRole('button', { name: 'Connect Gmail' })).toBeInTheDocument()
  })

  it('renders protocol telemetry below an Email Sync reply', async () => {
    const AiAssistantDrawer = await loadDrawer(true)
    mocks.sendAiChat.mockResolvedValue({
      reply: 'Email scan complete.',
      generatedAt: '2026-12-11T04:51:57Z',
      telemetry: {
        protocol: 'mcp',
        dryRun: false,
        discovery: {
          protocol: 'mcp',
          durationMs: 42,
          toolCount: 2,
          estimatedSchemaTokens: 1400,
        },
        toolCalls: [
          {
            protocol: 'mcp',
            toolName: 'add_expense',
            args: {},
            durationMs: 64,
            wireFormat: 'json-rpc-2.0',
            status: 'created',
            requestPreview: { jsonrpc: '2.0' },
            responsePreview: { result: 'created' },
            isError: false,
          },
        ],
        totalToolDurationMs: 64,
      },
    })

    render(
      <AiAssistantDrawer
        categories={[]}
        selectedMonth="2026-12"
        user={{ email: 'person@example.com', displayName: 'Person' }}
        activeWorkspaceId="workspace-1"
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Open Finance AI' }))
    fireEvent.click(screen.getByRole('button', { name: 'Email Sync' }))
    fireEvent.click(screen.getByRole('button', {
      name: 'Scan transaction emails & log expenses',
    }))

    await waitFor(() => {
      expect(mocks.sendAiChat).toHaveBeenCalledWith(
        'Scan my recent transaction emails from the last 48 hours and log any new expenses.',
        'utcp',
        false,
        'workspace-1',
        expect.any(AbortSignal),
      )
      expect(screen.getByText('Discovery: 42ms')).toBeInTheDocument()
    })
    expect(screen.getByText('Calls: 1 (64ms)')).toBeInTheDocument()
  })
})
