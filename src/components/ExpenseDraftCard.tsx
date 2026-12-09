import { useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import type { Category, PaymentMode, StoredTransactionType } from '../types/finance'
import type { ExpenseDraft } from '../types/ai'
import { db } from '../lib/firebase'
import { rupeesToPaise } from '../lib/format'
import { useAuth } from '../context/useAuth'

const paymentModes: PaymentMode[] = ['UPI', 'CARD', 'CASH']

interface ExpenseDraftCardProps {
  draft: ExpenseDraft
  sourceText: string
  categories: Category[]
  user: Pick<User, 'email' | 'displayName'>
  onDiscard: () => void
}

function isValidDate(value: string): boolean {
  if (!/^20[2-9]\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function ExpenseDraftCard({ draft: initialDraft, sourceText, categories, user, onDiscard }: ExpenseDraftCardProps) {
  const { activeWorkspaceId, memberCount } = useAuth()
  const [draft, setDraft] = useState(initialDraft)
  const [amount, setAmount] = useState((initialDraft.amountPaise / 100).toFixed(2))
  const [note, setNote] = useState(sourceText.trim().slice(0, 120))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeCategories = categories.filter(
    (category) => category.isActive !== false && category.type === draft.type.toLowerCase(),
  )
  const selectedCategory = activeCategories.find((category) => category.id === draft.categoryId)
    ?? activeCategories[0]

  function changeType(type: StoredTransactionType) {
    const category = categories.find(
      (item) => item.isActive !== false && item.type === type.toLowerCase(),
    )
    setDraft((current) => ({
      ...current,
      type,
      categoryId: category?.id ?? '',
    }))
  }

  async function confirmAndSave() {
    if (saving || saved) return
    setError(null)
    let amountPaise: number
    try {
      amountPaise = rupeesToPaise(amount)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid amount.')
      return
    }

    if (!selectedCategory) {
      setError('Choose an active category before saving.')
      return
    }
    if (!isValidDate(draft.txnDate)) {
      setError('Choose a valid transaction date.')
      return
    }
    if (!user.email) {
      setError('Your account email is unavailable. Sign in again to continue.')
      return
    }

    setSaving(true)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await addDoc(collection(db, 'workspaces', activeWorkspaceId, 'transactions'), {
        amountPaise,
        type: draft.type,
        categoryId: selectedCategory.id,
        paymentMode: draft.paymentMode,
        note: note.trim(),
        txnDate: draft.txnDate,
        monthKey: draft.txnDate.slice(0, 7),
        loggedByEmail: user.email,
        loggedByName: user.displayName?.trim() || user.email.trim(),
        scope: memberCount <= 1 ? 'PERSONAL' : 'SHARED',
        createdAt: serverTimestamp(),
      })
      setSaved(true)
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this transaction.')
    } finally {
      setSaving(false)
    }
  }

  const needsDoubleCheck = Boolean(draft.clarificationNote) || draft.confidence < 0.7
  const controlsDisabled = saving || saved

  return (
    <section
      aria-label="Review parsed transaction"
      className={`w-full rounded-2xl border p-4 ${
        saved ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white'
      }`}
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {saved ? 'Saved to ledger' : 'Review transaction'}
        </h3>
        {needsDoubleCheck && !saved && (
          <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-800">
            Double-check details
          </span>
        )}
      </header>

      {saved ? (
        <p role="status" className="text-sm font-medium text-emerald-800">Saved to ledger</p>
      ) : (
        <>
          <label className="block text-xs font-medium text-slate-600">
            Amount (₹)
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              disabled={controlsDisabled}
              onChange={(event) => setAmount(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-lg font-semibold tabular-nums text-slate-900 disabled:bg-slate-100"
            />
          </label>

          <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Transaction type">
            {(['EXPENSE', 'INCOME'] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={draft.type === type}
                disabled={controlsDisabled}
                onClick={() => changeType(type)}
                className={`min-h-10 rounded-lg text-xs font-semibold ${
                  draft.type === type ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {type === 'EXPENSE' ? 'Expense' : 'Income'}
              </button>
            ))}
          </div>

          <label className="mt-3 block text-xs font-medium text-slate-600">
            Category
            <select
              value={selectedCategory?.id ?? ''}
              disabled={controlsDisabled || activeCategories.length === 0}
              onChange={(event) => setDraft((current) => ({ ...current, categoryId: event.target.value }))}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 disabled:bg-slate-100"
            >
              {activeCategories.length === 0 && <option value="">No active categories</option>}
              {activeCategories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </label>

          <label className="mt-3 block text-xs font-medium text-slate-600">
            Note
            <input
              type="text"
              maxLength={120}
              value={note}
              disabled={controlsDisabled}
              onChange={(event) => setNote(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 disabled:bg-slate-100"
            />
          </label>

          <div className="mt-3">
            <p className="text-xs font-medium text-slate-600">Payment mode</p>
            <div className="mt-1 grid grid-cols-3 gap-1.5" role="group" aria-label="Payment mode">
              {paymentModes.map((paymentMode) => (
                <button
                  key={paymentMode}
                  type="button"
                  aria-pressed={draft.paymentMode === paymentMode}
                  disabled={controlsDisabled}
                  onClick={() => setDraft((current) => ({ ...current, paymentMode }))}
                  className={`min-h-10 rounded-lg text-xs font-semibold ${
                    draft.paymentMode === paymentMode ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {paymentMode}
                </button>
              ))}
            </div>
          </div>

          <label className="mt-3 block text-xs font-medium text-slate-600">
            Transaction date
            <input
              type="date"
              value={draft.txnDate}
              disabled={controlsDisabled}
              onChange={(event) => setDraft((current) => ({
                ...current,
                txnDate: event.target.value,
                monthKey: event.target.value.slice(0, 7),
              }))}
              className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 disabled:bg-slate-100"
            />
          </label>

          {draft.clarificationNote && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {draft.clarificationNote}
            </p>
          )}
          {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={() => void confirmAndSave()}
              className="min-h-11 rounded-xl bg-blue-700 px-2 text-xs font-semibold text-white disabled:bg-slate-300"
            >
              {saving ? 'Saving…' : 'Confirm & Save'}
            </button>
            <button
              type="button"
              disabled={controlsDisabled}
              onClick={onDiscard}
              className="min-h-11 rounded-xl border border-slate-200 px-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Discard
            </button>
          </div>
        </>
      )}
    </section>
  )
}
