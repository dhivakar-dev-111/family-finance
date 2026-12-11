import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

vi.mock('./GmailStatusPill', () => ({
  GmailStatusPill: () => null,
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
