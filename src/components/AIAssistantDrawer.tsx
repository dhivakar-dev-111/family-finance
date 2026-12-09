import { useEffect, useState, type FormEvent } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { Bot, LoaderCircle, MessageCircle, Send, Sparkles, X } from 'lucide-react'
import { auth, db } from '../lib/firebase'
import { getMonthKey, rupeesToPaise } from '../lib/format'
import { useAuth } from '../context/useAuth'
import type { Category, StoredTransactionType, PaymentMode } from '../types/finance'

const apiBaseUrl = (import.meta.env.VITE_AI_API_URL ?? '').trim().replace(/\/+$/, '')
const paymentModes: PaymentMode[] = ['UPI', 'CARD', 'CASH']

type ChatMessage = { role: 'user' | 'assistant'; content: string }
type ExpenseDraft = {
  amountPaise: number
  type: StoredTransactionType
  categoryId: string
  paymentMode: PaymentMode
  scope: 'SHARED' | 'PERSONAL'
  reason: string
  txnDate: string
  monthKey: string
  confidence: number
  clarificationNote?: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPaymentMode(value: unknown): value is PaymentMode {
  return typeof value === 'string' && paymentModes.some((paymentMode) => paymentMode === value)
}

function isDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function parseExpenseDraft(value: unknown): ExpenseDraft {
  if (!isRecord(value)) throw new Error('The assistant returned an invalid transaction draft.')
  const {
    amountPaise,
    type,
    categoryId,
    paymentMode,
    scope,
    reason,
    txnDate,
    monthKey,
    confidence,
    clarificationNote,
  } = value
  if (
    typeof amountPaise !== 'number'
    || !Number.isSafeInteger(amountPaise)
    || amountPaise <= 0
    || (type !== 'EXPENSE' && type !== 'INCOME')
    || typeof categoryId !== 'string'
    || !isPaymentMode(paymentMode)
    || (scope !== 'SHARED' && scope !== 'PERSONAL')
    || typeof reason !== 'string'
    || typeof txnDate !== 'string'
    || !isDateString(txnDate)
    || typeof monthKey !== 'string'
    || monthKey !== getMonthKey(txnDate)
    || typeof confidence !== 'number'
    || !Number.isFinite(confidence)
    || confidence < 0
    || confidence > 1
    || (clarificationNote !== undefined && clarificationNote !== null && typeof clarificationNote !== 'string')
  ) {
    throw new Error('The assistant returned an invalid transaction draft.')
  }
  return {
    amountPaise,
    type,
    categoryId,
    paymentMode,
    scope,
    reason,
    txnDate,
    monthKey,
    confidence,
    clarificationNote,
  }
}

async function postToAssistant(path: string, payload: object): Promise<unknown> {
  if (!apiBaseUrl) throw new Error('AI Assistant is not configured.')
  const user = auth.currentUser
  if (!user) throw new Error('Sign in again to use the AI Assistant.')

  const send = async (token: string) => fetch(`${apiBaseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  })

  let response = await send(await user.getIdToken())
  if (response.status === 401) {
    response = await send(await user.getIdToken(true))
  }
  if (!response.ok) {
    const responseText = (await response.text()).trim()
    const detail = responseText ? `: ${responseText.slice(0, 300)}` : ''
    throw new Error(`AI service request failed (${response.status})${detail}`)
  }
  return response.json()
}

function apiError(error: unknown): string {
  return error instanceof Error ? error.message : 'The AI request failed. Please try again.'
}

interface AIAssistantDrawerProps {
  categories: Category[]
  selectedMonth: string
}

export function AIAssistantDrawer({ categories, selectedMonth }: AIAssistantDrawerProps) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'ask' | 'quick-log'>('ask')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [question, setQuestion] = useState('')
  const [logText, setLogText] = useState('')
  const [draft, setDraft] = useState<ExpenseDraft | null>(null)
  const [draftAmount, setDraftAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, open])

  async function askQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = question.trim()
    if (!message || busy) return
    setError(null)
    setQuestion('')
    setMessages((current) => [...current, { role: 'user', content: message }])
    setBusy(true)
    try {
      const result = await postToAssistant('/api/v1/chat/ask', {
        message,
        selectedMonth,
      })
      const reply = isRecord(result) ? result.reply : undefined
      const generatedAt = isRecord(result) ? result.generatedAt : undefined
      if (typeof reply !== 'string' || typeof generatedAt !== 'string') {
        throw new Error('The assistant returned an invalid answer.')
      }
      setMessages((current) => [...current, { role: 'assistant', content: reply }])
    } catch (requestError: unknown) {
      setError(apiError(requestError))
    } finally {
      setBusy(false)
    }
  }

  async function parseExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = logText.trim()
    if (!text || busy) return
    setError(null)
    setNotice(null)
    setDraft(null)
    setBusy(true)
    try {
      const result = await postToAssistant('/api/v1/chat/parse-expense', { text })
      const parsedDraft = parseExpenseDraft(result)
      setDraft(parsedDraft)
      setDraftAmount((parsedDraft.amountPaise / 100).toFixed(2))
    } catch (requestError: unknown) {
      setError(apiError(requestError))
    } finally {
      setBusy(false)
    }
  }

  async function saveDraft() {
    if (!draft || busy) return
    let amountPaise: number
    try {
      amountPaise = rupeesToPaise(draftAmount)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid amount.')
      return
    }
    const selectedCategory = categories.find(
      (category) =>
        category.id === draft.categoryId
        && category.type === draft.type.toLowerCase()
        && category.isActive !== false,
    )
    if (!selectedCategory) {
      setError('Choose an active category for this transaction.')
      return
    }
    if (!user?.email) {
      setError('Your account email is unavailable. Sign in again to continue.')
      return
    }
    if (!isDateString(draft.txnDate)) {
      setError('Choose a valid transaction date.')
      return
    }

    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      await addDoc(collection(db, 'transactions'), {
        amountPaise,
        txnDate: draft.txnDate,
        monthKey: getMonthKey(draft.txnDate),
        categoryId: selectedCategory.id,
        type: draft.type,
        paymentMode: draft.paymentMode,
        note: draft.reason.trim().slice(0, 120),
        loggedByEmail: user.email,
        loggedByName: user.displayName?.trim() || user.email.trim(),
        createdAt: serverTimestamp(),
      })
      setDraft(null)
      setLogText('')
      setNotice('Transaction saved.')
    } catch (saveError: unknown) {
      setError(apiError(saveError))
    } finally {
      setBusy(false)
    }
  }

  function updateDraft(patch: Partial<ExpenseDraft>) {
    setDraft((current) => current ? { ...current, ...patch } : current)
  }

  const draftCategories = draft
    ? categories.filter((category) => category.type === draft.type.toLowerCase() && category.isActive !== false)
    : []

  return (
    <>
      <div className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-30 flex flex-col items-end gap-1">
        <button
          type="button"
          disabled={!apiBaseUrl}
          onClick={() => {
            setError(null)
            setOpen(true)
          }}
          aria-label="Open AI Assistant"
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-blue-700 px-4 text-sm font-semibold text-white shadow-lg transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          <MessageCircle aria-hidden="true" size={18} />
          AI Assistant
        </button>
        {!apiBaseUrl && (
          <span className="rounded-md bg-white/90 px-2 py-1 text-[10px] text-slate-500 shadow-sm">
            AI unavailable: configure VITE_AI_API_URL
          </span>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/40 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) setOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="AI Assistant"
            className="flex h-[min(90dvh,760px)] w-full max-w-[480px] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
          >
            <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="flex size-9 items-center justify-center rounded-full bg-blue-50 text-blue-700">
                  <Bot aria-hidden="true" size={19} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">AI Assistant</h2>
                  <p className="text-[11px] text-slate-500">Family Finance · {selectedMonth}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                aria-label="Close AI Assistant"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X aria-hidden="true" size={19} />
              </button>
            </header>

            <div className="grid grid-cols-2 border-b border-slate-200 p-2">
              <button
                type="button"
                aria-pressed={mode === 'ask'}
                onClick={() => { setMode('ask'); setError(null); setNotice(null) }}
                className={`min-h-10 rounded-lg text-sm font-medium ${mode === 'ask' ? 'bg-blue-50 text-blue-800' : 'text-slate-500'}`}
              >
                Ask
              </button>
              <button
                type="button"
                aria-pressed={mode === 'quick-log'}
                onClick={() => { setMode('quick-log'); setError(null); setNotice(null) }}
                className={`min-h-10 rounded-lg text-sm font-medium ${mode === 'quick-log' ? 'bg-blue-50 text-blue-800' : 'text-slate-500'}`}
              >
                Quick log
              </button>
            </div>

            {mode === 'ask' ? (
              <>
                <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                  {messages.length === 0 && (
                    <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
                      <p className="flex items-center gap-2 font-semibold text-slate-800">
                        <Sparkles aria-hidden="true" size={16} className="text-blue-600" />
                        Ask about your budget or goals
                      </p>
                      <p className="mt-2 text-xs leading-relaxed">
                        I can help with your family finances for {selectedMonth}.
                      </p>
                    </div>
                  )}
                  {messages.map((message, index) => (
                    <div
                      key={`${message.role}-${index}`}
                      className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3 py-2.5 text-sm leading-relaxed ${
                        message.role === 'user'
                          ? 'ml-auto bg-blue-700 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {message.content}
                    </div>
                  ))}
                  {busy && (
                    <p className="flex items-center gap-2 text-xs text-slate-500">
                      <LoaderCircle aria-hidden="true" size={15} className="animate-spin" />
                      Thinking…
                    </p>
                  )}
                </div>
                <form onSubmit={(event) => void askQuestion(event)} className="border-t border-slate-200 p-3">
                  {error && <p role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
                  <div className="flex items-end gap-2">
                    <textarea
                      value={question}
                      onChange={(event) => setQuestion(event.target.value)}
                      maxLength={2000}
                      rows={2}
                      placeholder="Ask about your budget…"
                      aria-label="Ask the AI Assistant"
                      className="min-h-12 flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={busy || !question.trim()}
                      aria-label="Send question"
                      className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white disabled:bg-slate-300"
                    >
                      <Send aria-hidden="true" size={18} />
                    </button>
                  </div>
                  <p className="mt-2 text-center text-[10px] text-slate-400">AI responses can be inaccurate. Review important details.</p>
                </form>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto p-4">
                <p className="mb-3 text-sm text-slate-600">
                  Describe an expense or income. Review the parsed details before saving.
                </p>
                <form onSubmit={(event) => void parseExpense(event)}>
                  <label htmlFor="ai-expense-text" className="sr-only">Describe a transaction</label>
                  <textarea
                    id="ai-expense-text"
                    value={logText}
                    onChange={(event) => setLogText(event.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder="e.g. Paid ₹450 for groceries by UPI today"
                    className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={busy || !logText.trim()}
                    className="mt-2 min-h-11 w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300"
                  >
                    {busy && !draft ? 'Parsing…' : 'Parse transaction'}
                  </button>
                </form>

                {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
                {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}

                {draft && (
                  <section className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4" aria-label="Review transaction draft">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-500">Review before saving</p>
                        <label className="mt-1 flex items-center gap-1 text-2xl font-bold tabular-nums text-slate-900">
                          <span aria-hidden="true">₹</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label="Transaction amount in rupees"
                            value={draftAmount}
                            onChange={(event) => setDraftAmount(event.target.value)}
                            className="w-36 rounded-md bg-transparent outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </label>
                      </div>
                      <label className="text-xs font-medium text-slate-600">
                        Type
                        <select
                          value={draft.type}
                          onChange={(event) => {
                            if (event.target.value === 'EXPENSE' || event.target.value === 'INCOME') {
                              updateDraft({ type: event.target.value, categoryId: '' })
                            }
                          }}
                          className="mt-1 min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800"
                        >
                          <option value="EXPENSE">Expense</option>
                          <option value="INCOME">Income</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-4 space-y-3">
                      <label className="block text-xs font-medium text-slate-600">
                        Category
                        <select
                          value={draftCategories.some((category) => category.id === draft.categoryId) ? draft.categoryId : ''}
                          onChange={(event) => updateDraft({ categoryId: event.target.value })}
                          className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
                        >
                          <option value="">Choose a category</option>
                          {draftCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-slate-600">
                        Date
                        <input
                          type="date"
                          value={draft.txnDate}
                          onChange={(event) => updateDraft({ txnDate: event.target.value, monthKey: getMonthKey(event.target.value) })}
                          className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
                        />
                      </label>
                      <label className="block text-xs font-medium text-slate-600">
                        Payment mode
                        <select
                          value={draft.paymentMode}
                          onChange={(event) => {
                            if (isPaymentMode(event.target.value)) updateDraft({ paymentMode: event.target.value })
                          }}
                          className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
                        >
                          {paymentModes.map((paymentMode) => <option key={paymentMode} value={paymentMode}>{paymentMode}</option>)}
                        </select>
                      </label>
                      <label className="block text-xs font-medium text-slate-600">
                        Note
                        <input
                          type="text"
                          maxLength={120}
                          value={draft.reason}
                          onChange={(event) => updateDraft({ reason: event.target.value })}
                          className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
                        />
                      </label>
                    </div>
                    <p className="mt-3 text-[11px] text-slate-500">
                      Confidence: {Math.round(draft.confidence * 100)}% · {draft.scope === 'SHARED' ? 'Shared' : 'Personal'} classification
                    </p>
                    <p className="mt-1 text-[10px] text-slate-400">
                      Scope is shown for context; the current transaction format does not store it.
                    </p>
                    {draft.clarificationNote && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{draft.clarificationNote}</p>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveDraft()}
                      className="mt-4 min-h-11 w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300"
                    >
                      {busy ? 'Saving…' : 'Confirm and save'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { setDraft(null); setError(null) }}
                      className="mt-2 min-h-10 w-full rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 disabled:opacity-50"
                    >
                      Discard draft
                    </button>
                  </section>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  )
}
