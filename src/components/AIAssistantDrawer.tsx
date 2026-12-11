import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { User } from 'firebase/auth'
import { Bot, LoaderCircle, Send, Sparkles, X } from 'lucide-react'
import {
  AiClientError,
  askFinanceAi,
  isAiClientConfigured,
  parseExpenseText,
  sendAiChat,
} from '../lib/aiClient'
import type { Category } from '../types/finance'
import type {
  ChatMessage,
  ProtocolMode,
} from '../types/ai'
import { ExpenseDraftCard } from './ExpenseDraftCard'
import { GmailStatusPill } from './GmailStatusPill'
import { ProtocolTelemetryCard } from './ProtocolTelemetryCard'

interface AiAssistantDrawerProps {
  categories: Category[]
  selectedMonth: string
  user: Pick<User, 'email' | 'displayName'>
  activeWorkspaceId: string | null
  onExpenseCreated?: () => void
}

interface TelemetryComparison {
  protocol: ProtocolMode
  discoveryDeltaMs: number
  totalDeltaMs: number
}

const askStarters = [
  'This month summary',
  'Which budgets are close to limit?',
  'How are our savings goals tracking?',
]
const quickLogExamples = ['340 vegetables UPI', '500 petrol personal']
const scanEmailsPrompt = 'Scan my recent transaction emails from the last 48 hours and log any new expenses.'
const protocolStorageKey = 'finance_ai_protocol_mode'
const dryRunStorageKey = 'finance_ai_dry_run'
const ENABLE_AI_DEV_TOOLS = import.meta.env.VITE_ENABLE_AI_DEV_TOOLS === 'true'

function getStoredProtocol(): ProtocolMode {
  if (!ENABLE_AI_DEV_TOOLS) return 'utcp'
  return localStorage.getItem(protocolStorageKey) === 'mcp' ? 'mcp' : 'utcp'
}

function getStoredDryRun(): boolean {
  return localStorage.getItem(dryRunStorageKey) === 'true'
}

function getLatestTelemetryMessageId(messages: ChatMessage[]): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message.role === 'assistant-reply' && message.telemetry) return message.id
  }
  return null
}

function getTelemetryComparison(
  messages: ChatMessage[],
  messageId: string,
): TelemetryComparison | undefined {
  const messageIndex = messages.findIndex((message) => message.id === messageId)
  if (messageIndex < 0) return undefined
  const current = messages[messageIndex]
  if (current.role !== 'assistant-reply' || !current.telemetry) return undefined
  const previous = [...messages.slice(0, messageIndex)].reverse().find(
    (message): message is Extract<ChatMessage, { role: 'assistant-reply' }> =>
      message.role === 'assistant-reply'
      && Boolean(message.telemetry)
      && message.telemetry?.protocol !== current.telemetry?.protocol,
  )
  if (!previous?.telemetry) return undefined
  return {
    protocol: previous.telemetry.protocol,
    discoveryDeltaMs: current.telemetry.discovery.durationMs - previous.telemetry.discovery.durationMs,
    totalDeltaMs: current.telemetry.totalToolDurationMs - previous.telemetry.totalToolDurationMs,
  }
}

export function AiAssistantDrawer({
  categories,
  selectedMonth,
  user,
  activeWorkspaceId,
  onExpenseCreated,
}: AiAssistantDrawerProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'ask' | 'quick-log' | 'email-sync'>('ask')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [emailSyncMessages, setEmailSyncMessages] = useState<ChatMessage[]>([])
  const [composerText, setComposerText] = useState('')
  const [busy, setBusy] = useState(false)
  const [wakingUp, setWakingUp] = useState(false)
  const [protocol, setProtocol] = useState<ProtocolMode>(getStoredProtocol)
  const [dryRun, setDryRun] = useState(getStoredDryRun)
  const messageSequence = useRef(0)
  const activeRequest = useRef<AbortController | null>(null)
  const feedRef = useRef<HTMLDivElement>(null)

  function nextId(): string {
    messageSequence.current += 1
    return `ai-message-${messageSequence.current}`
  }

  function addErrorMessage(error: unknown) {
    if (error instanceof AiClientError && error.kind === 'cancelled') return
    const message = error instanceof Error
      ? error.message
      : 'AI service could not process this request. Please try again.'
    const id = nextId()
    setMessages((current) => [...current, { id, role: 'error', content: message }])
  }

  function addEmailSyncErrorMessage(error: unknown) {
    if (error instanceof AiClientError && error.kind === 'cancelled') return
    const message = error instanceof Error
      ? error.message
      : 'AI service could not process this request. Please try again.'
    const id = nextId()
    setEmailSyncMessages((current) => [...current, { id, role: 'error', content: message }])
  }

  async function runRequest<T>(request: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController()
    activeRequest.current = controller
    setBusy(true)
    setWakingUp(false)
    const wakeTimer = window.setTimeout(() => setWakingUp(true), 5000)
    try {
      return await request(controller.signal)
    } finally {
      window.clearTimeout(wakeTimer)
      if (activeRequest.current === controller) activeRequest.current = null
      setBusy(false)
      setWakingUp(false)
    }
  }

  function closeDrawer() {
    activeRequest.current?.abort()
    setOpen(false)
  }

  function clearChat() {
    activeRequest.current?.abort()
    setMessages([])
    setEmailSyncMessages([])
    setComposerText('')
  }

  function changeProtocol(nextProtocol: ProtocolMode) {
    setProtocol(nextProtocol)
    localStorage.setItem(protocolStorageKey, nextProtocol)
  }

  function changeDryRun(nextDryRun: boolean) {
    setDryRun(nextDryRun)
    localStorage.setItem(dryRunStorageKey, String(nextDryRun))
  }

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDrawer()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy, wakingUp, open])

  async function sendQuestion(text: string) {
    const message = text.trim()
    if (!message || busy) return
    setComposerText('')
    const userMessageId = nextId()
    setMessages((current) => [...current, { id: userMessageId, role: 'user', content: message }])
    try {
      const answer = await runRequest((signal) =>
        askFinanceAi(message, selectedMonth, protocol, dryRun, signal),
      )
      const replyId = nextId()
      if (
        answer.telemetry?.dryRun === false
        && answer.telemetry.toolCalls.some(
          (call) => call.toolName === 'add_expense' && call.status === 'created',
        )
      ) {
        onExpenseCreated?.()
      }
      setMessages((current) => [
        ...current,
        {
          id: replyId,
          role: 'assistant-reply',
          content: answer.reply,
          generatedAt: answer.generatedAt,
          telemetry: answer.telemetry,
        },
      ])
    } catch (error: unknown) {
      addErrorMessage(error)
    }
  }

  async function sendQuickLog(text: string) {
    const description = text.trim()
    if (!description || busy) return
    setComposerText('')
    const userMessageId = nextId()
    setMessages((current) => [...current, { id: userMessageId, role: 'user', content: description }])
    try {
      const draft = await runRequest((signal) =>
        parseExpenseText(description, protocol, dryRun, signal),
      )
      const draftMessageId = nextId()
      setMessages((current) => [
        ...current,
        { id: draftMessageId, role: 'expense-draft', draft, sourceText: description },
      ])
    } catch (error: unknown) {
      addErrorMessage(error)
    }
  }

  async function sendEmailSync(text: string) {
    const message = text.trim()
    if (!message || busy) return
    if (!activeWorkspaceId) {
      addEmailSyncErrorMessage(new Error('Your workspace is still loading.'))
      return
    }
    setComposerText('')
    const userMessageId = nextId()
    setEmailSyncMessages((current) => [
      ...current,
      { id: userMessageId, role: 'user', content: message },
    ])
    try {
      const answer = await runRequest((signal) =>
        sendAiChat(
          message,
          ENABLE_AI_DEV_TOOLS ? protocol : 'utcp',
          ENABLE_AI_DEV_TOOLS && dryRun,
          activeWorkspaceId,
          signal,
        ),
      )
      const replyId = nextId()
      if (
        answer.telemetry?.dryRun === false
        && answer.telemetry.toolCalls.some(
          (call) => call.toolName === 'add_expense' && call.status === 'created',
        )
      ) {
        onExpenseCreated?.()
      }
      setEmailSyncMessages((current) => [
        ...current,
        {
          id: replyId,
          role: 'assistant-reply',
          content: answer.reply,
          generatedAt: answer.generatedAt ?? new Date().toISOString(),
          telemetry: answer.telemetry,
        },
      ])
    } catch (error: unknown) {
      addEmailSyncErrorMessage(error)
    }
  }

  function submitComposer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode === 'ask') {
      void sendQuestion(composerText)
    } else if (mode === 'quick-log') {
      void sendQuickLog(composerText)
    } else {
      void sendEmailSync(composerText)
    }

  }

  const visibleMessages = mode === 'email-sync' ? emailSyncMessages : messages
  const latestTelemetryMessageId = getLatestTelemetryMessageId(visibleMessages)

  return (
    <>
      <div className="pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-full max-w-[480px] -translate-x-1/2 justify-end px-4">
        <button
          type="button"
          disabled={!isAiClientConfigured}
          onClick={() => setOpen(true)}
          aria-label="Open Finance AI"
          className="pointer-events-auto inline-flex min-h-12 items-center gap-2 rounded-full bg-blue-700 px-4 text-sm font-semibold text-white shadow-lg transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          <Sparkles aria-hidden="true" size={18} />
          Finance AI
        </button>
        {!isAiClientConfigured && (
          <span className="pointer-events-auto absolute right-4 top-full mt-1 rounded-md bg-white/90 px-2 py-1 text-[10px] text-slate-500 shadow-sm">
            Configure VITE_AI_API_URL to enable
          </span>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/40 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDrawer()
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Finance AI"
            className="flex h-[85dvh] w-full max-w-[480px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
          >
            <header className="shrink-0 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                    <Bot aria-hidden="true" size={19} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900">Finance AI</h2>
                    <span className="mt-0.5 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium tabular-nums text-slate-600">
                      {selectedMonth}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={clearChat}
                    className="min-h-9 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={closeDrawer}
                    aria-label="Close Finance AI"
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  >
                    <X aria-hidden="true" size={19} />
                  </button>
                </div>
              </div>
            </header>

            <div className="shrink-0 p-3">
              <div className="grid grid-cols-3 rounded-xl bg-slate-100 p-1" role="group" aria-label="Assistant mode">
                <button
                  type="button"
                  aria-pressed={mode === 'ask'}
                  onClick={() => setMode('ask')}
                  className={`min-h-10 rounded-lg text-xs font-semibold ${
                    mode === 'ask' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Ask Budget
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'quick-log'}
                  onClick={() => setMode('quick-log')}
                  className={`min-h-10 rounded-lg text-xs font-semibold ${
                    mode === 'quick-log' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Quick Log
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'email-sync'}
                  onClick={() => setMode('email-sync')}
                  className={`min-h-10 rounded-lg text-xs font-semibold ${
                    mode === 'email-sync' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Email Sync
                </button>
              </div>
            </div>

            {mode === 'email-sync' && (
              <div className="shrink-0 px-3 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  {ENABLE_AI_DEV_TOOLS && (
                    <>
                      <div
                        role="radiogroup"
                        aria-label="AI protocol"
                        className="inline-flex rounded-lg bg-slate-100 p-1"
                      >
                        {(['mcp', 'utcp'] as const).map((option) => (
                          <button
                            key={option}
                            type="button"
                            role="radio"
                            aria-checked={protocol === option}
                            aria-pressed={protocol === option}
                            disabled={busy}
                            title={option === 'mcp'
                              ? 'Calls tools via stateless JSON-RPC 2.0 MCP server (/mcp)'
                              : 'Reads /utcp JSON manual and calls REST APIs directly'}
                            onClick={() => changeProtocol(option)}
                            className={`min-h-8 rounded-md px-3 text-[10px] font-bold ${
                              protocol === option
                                ? option === 'mcp'
                                  ? 'bg-blue-700 text-white shadow-sm'
                                  : 'bg-violet-700 text-white shadow-sm'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {option.toUpperCase()}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label="Dry Run"
                        aria-checked={dryRun}
                        disabled={busy}
                        title="Simulate expense creation without saving to DB so you can compare MCP vs. UTCP back-to-back."
                        onClick={() => changeDryRun(!dryRun)}
                        className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                      >
                        <span className={`relative h-5 w-9 rounded-full transition ${
                          dryRun ? 'bg-amber-500' : 'bg-slate-300'
                        }`}>
                          <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition ${
                            dryRun ? 'left-[18px]' : 'left-0.5'
                          }`} />
                        </span>
                        Dry Run
                      </button>
                    </>
                  )}
                  <GmailStatusPill showMockMode={ENABLE_AI_DEV_TOOLS} />
                </div>
              </div>
            )}

            <div ref={feedRef} className="flex-1 space-y-3 overflow-y-auto px-4 pb-4" aria-live="polite">
              {visibleMessages.length === 0 && (
                <div className="rounded-2xl bg-slate-50 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <Sparkles aria-hidden="true" size={16} className="text-blue-600" />
                    {mode === 'ask'
                      ? 'Ask about your budget or goals'
                      : mode === 'quick-log'
                        ? 'Log a transaction in plain language'
                        : 'Sync recent transaction emails'}
                  </p>
                  {mode !== 'email-sync' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(mode === 'ask' ? askStarters : quickLogExamples).map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          onClick={() => {
                            if (mode === 'ask') void sendQuestion(starter)
                            else setComposerText(starter)
                          }}
                          className="min-h-9 rounded-full border border-slate-200 bg-white px-3 text-left text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50"
                        >
                          {starter}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {visibleMessages.map((message) => {
                if (message.role === 'expense-draft') {
                  return (
                    <div key={message.id} className="max-w-[96%]">
                      <ExpenseDraftCard
                        draft={message.draft}
                        sourceText={message.sourceText}
                        categories={categories}
                        user={user}
                        onDiscard={() => setMessages((current) => current.filter((item) => item.id !== message.id))}
                      />
                    </div>
                  )
                }
                if (message.role === 'error') {
                  return (
                    <p key={message.id} role="alert" className="max-w-[92%] rounded-2xl bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-700">
                      {message.content}
                    </p>
                  )
                }
                if (message.role === 'assistant-reply') {
                  const comparison = message.id === latestTelemetryMessageId
                    ? getTelemetryComparison(visibleMessages, message.id)
                    : undefined
                  return (
                    <div key={message.id} className="max-w-[96%]">
                      <div className="whitespace-pre-wrap rounded-2xl bg-slate-100 px-3 py-2.5 text-sm leading-relaxed text-slate-800">
                        {message.content}
                      </div>
                      {mode === 'email-sync' && ENABLE_AI_DEV_TOOLS && message.telemetry && (
                        <ProtocolTelemetryCard telemetry={message.telemetry} comparison={comparison} />
                      )}
                    </div>
                  )
                }
                return (
                  <div
                    key={message.id}
                    className="ml-auto max-w-[90%] whitespace-pre-wrap rounded-2xl bg-blue-700 px-3 py-2.5 text-sm leading-relaxed text-white"
                  >
                    {message.content}
                  </div>
                )
              })}
              {busy && (
                <p className="flex items-center gap-2 text-xs text-slate-500">
                  <LoaderCircle aria-hidden="true" size={15} className="animate-spin" />
                  {wakingUp
                    ? `Waking up AI service via ${protocol.toUpperCase()}… (first message can take ~30s)`
                    : `Running via ${protocol.toUpperCase()}...`}
                </p>
              )}
            </div>

            <form
              onSubmit={submitComposer}
              className="shrink-0 border-t border-slate-200 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
            >
              {mode === 'email-sync' && ENABLE_AI_DEV_TOOLS && dryRun && (
                <p role="status" className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-[10px] font-medium text-amber-800">
                  Dry Run Active — no expenses will be saved
                </p>
              )}
              {mode === 'email-sync' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendEmailSync(scanEmailsPrompt)}
                  className="mb-2 min-h-9 rounded-full border border-blue-200 bg-blue-50 px-3 text-left text-[11px] font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                >
                  {ENABLE_AI_DEV_TOOLS
                    ? 'Scan transaction emails & log expenses'
                    : 'Sync transaction emails'}
                </button>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={composerText}
                  onChange={(event) => setComposerText(event.target.value)}
                  maxLength={mode === 'email-sync' ? 4000 : mode === 'quick-log' ? 500 : 2000}
                  disabled={busy}
                  placeholder={
                    mode === 'ask'
                      ? 'Ask about your budget…'
                      : mode === 'quick-log'
                        ? 'Describe a transaction…'
                        : 'Ask to scan transaction emails…'
                  }
                  aria-label={
                    mode === 'ask'
                      ? 'Ask about your budget'
                      : mode === 'quick-log'
                        ? 'Describe a transaction'
                        : 'Ask to scan transaction emails'
                  }
                  className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-500 disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={busy || !composerText.trim()}
                  aria-label={
                    mode === 'ask'
                      ? 'Send question'
                      : mode === 'quick-log'
                        ? 'Parse transaction'
                        : 'Send email sync request'
                  }
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white disabled:bg-slate-300"
                >
                  <Send aria-hidden="true" size={18} />
                </button>
              </div>
              {messages.length === 0 && mode === 'ask' && (
                <p className="mt-2 text-center text-[10px] text-slate-400">
                  AI responses can be inaccurate. Review important details.
                </p>
              )}
            </form>
          </section>
        </div>
      )}
    </>
  )
}
