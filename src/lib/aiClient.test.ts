import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  askFinanceAi,
  getGmailStatus,
  sendAiChat,
  setAiWorkspaceId,
} from './aiClient'

vi.mock('./firebase', () => ({
  auth: {
    currentUser: {
      getIdToken: vi.fn().mockResolvedValue('test-token'),
    },
  },
}))

describe('askFinanceAi', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        reply: 'Answer',
        generatedAt: '2026-12-11T04:51:57Z',
      }),
    }))
  })

  it('sends protocol and dry-run values in the chat request payload', async () => {
    await askFinanceAi('Summarize my budget', '2026-12', 'utcp', true)

    expect(fetch).toHaveBeenCalledWith(
      'https://ai.test/api/v1/chat/ask',
      expect.objectContaining({
        body: JSON.stringify({
          message: 'Summarize my budget',
          selectedMonth: '2026-12',
          protocol: 'utcp',
          dryRun: true,
        }),
      }),
    )
  })

  it('adds the workspace header to Gmail status requests', async () => {
    setAiWorkspaceId('workspace-1')
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        connected: true,
        status: 'connected',
        gmailEmail: 'person@example.com',
        lastSyncedAt: null,
        mockMode: false,
      }),
    } as unknown as Response)

    await getGmailStatus()

    expect(fetch).toHaveBeenCalledWith(
      'https://ai.test/api/auth/gmail/status',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
          'X-Workspace-Id': 'workspace-1',
        }),
      }),
    )
  })

  it('sends Email Sync messages, protocol, dry-run, and workspace header', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({
        reply: 'Email scan complete.',
      }),
    } as unknown as Response)

    await sendAiChat(
      '  Scan recent emails  ',
      'utcp',
      true,
      'workspace-1',
    )

    expect(fetch).toHaveBeenCalledWith(
      'https://ai.test/api/ai/email-sync',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
          'X-Workspace-Id': 'workspace-1',
        }),
        body: JSON.stringify({
          message: 'Scan recent emails',
          protocol: 'utcp',
          dryRun: true,
        }),
      }),
    )
  })
})
