import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore'
import { Plus, Repeat, X } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatINR, rupeesToPaise } from '../lib/format'
import type { Category, Transaction } from '../types/finance'
import { RecurringBillsManager } from './RecurringBillsManager'

type BudgetFilter = 'all' | 'person'

interface BudgetTabProps {
  categories: Category[]
  transactions: Transaction[]
  monthKey: string
  loading: boolean
  dataError: string | null
}

interface PersonOption {
  email: string
  name: string
}

export function BudgetTab({
  categories,
  transactions,
  monthKey,
  loading,
  dataError,
}: BudgetTabProps) {
  const [filter, setFilter] = useState<BudgetFilter>('all')
  const [personEmail, setPersonEmail] = useState('')
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [newCategoryOpen, setNewCategoryOpen] = useState(false)
  const [recurringOpen, setRecurringOpen] = useState(false)
  const [budgetInput, setBudgetInput] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [newCategoryBudget, setNewCategoryBudget] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const people = useMemo<PersonOption[]>(() => {
    const personMap = new Map<string, string>()
    for (const transaction of transactions) {
      if (transaction.loggedByEmail) {
        personMap.set(
          transaction.loggedByEmail,
          transaction.loggedByName || transaction.loggedByEmail,
        )
      }
    }
    return Array.from(personMap, ([email, name]) => ({ email, name }))
  }, [transactions])
  const selectedPersonEmail = personEmail || people[0]?.email || ''

  const filteredTransactions = useMemo(() => transactions.filter((transaction) => {
    if (filter === 'person' && selectedPersonEmail && transaction.loggedByEmail !== selectedPersonEmail) {
      return false
    }
    return true
  }), [filter, selectedPersonEmail, transactions])

  const spentPaise = filteredTransactions
    .filter((transaction) => transaction.type === 'EXPENSE')
    .reduce((total, transaction) => total + transaction.amountPaise, 0)
  const incomePaise = filteredTransactions
    .filter((transaction) => transaction.type === 'INCOME')
    .reduce((total, transaction) => total + transaction.amountPaise, 0)
  const expenseCategories = categories.filter((category) => category.type === 'expense')

  if (recurringOpen) {
    return <RecurringBillsManager categories={categories} onBack={() => setRecurringOpen(false)} />
  }

  function openBudgetEditor(category: Category) {
    setEditingCategory(category)
    setBudgetInput(
      category.monthlyLimitPaise ? String(category.monthlyLimitPaise / 100) : '',
    )
    setError(null)
  }

  async function saveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingCategory) return
    setError(null)
    let monthlyLimitPaise: number
    try {
      monthlyLimitPaise = rupeesToPaise(budgetInput)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid budget.')
      return
    }

    setSaving(true)
    try {
      await updateDoc(doc(db, 'categories', editingCategory.id), { monthlyLimitPaise })
      setEditingCategory(null)
      setNotice('Monthly budget updated')
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update this budget.')
    } finally {
      setSaving(false)
    }
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = categoryName.trim()
    if (!trimmedName) return
    setError(null)

    let monthlyLimitPaise: number
    try {
      monthlyLimitPaise = rupeesToPaise(newCategoryBudget)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid budget.')
      return
    }
    if (categories.some((category) => category.name.toLowerCase() === trimmedName.toLowerCase())) {
      setError('A category with this name already exists.')
      return
    }

    setSaving(true)
    try {
      const sortOrder = Math.max(-1, ...categories.map((category) => category.sortOrder)) + 1
      await addDoc(collection(db, 'categories'), {
        name: trimmedName,
        type: 'expense',
        color: 'slate',
        icon: 'Tag',
        sortOrder,
        monthlyLimitPaise,
      })
      setCategoryName('')
      setNewCategoryBudget('')
      setNewCategoryOpen(false)
      setNotice('Category added')
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not add this category.')
    } finally {
      setSaving(false)
    }
  }

  const filters: { value: BudgetFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'person', label: 'By Person' },
  ]

  return (
    <section>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{monthKey}</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Budget</h2>
        </div>
        <button
          type="button"
          onClick={() => setRecurringOpen(true)}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm"
        >
          <Repeat aria-hidden="true" size={15} /> Recurring
        </button>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {filters.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold ${
              filter === value
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {filter === 'person' && (
        <label className="mb-4 block text-xs font-medium text-slate-500">
          Person
          <select
            value={selectedPersonEmail}
            onChange={(event) => setPersonEmail(event.target.value)}
            disabled={people.length === 0}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
          >
            {people.map((person) => (
              <option key={person.email} value={person.email}>{person.name}</option>
            ))}
            {people.length === 0 && <option value="">No entries yet</option>}
          </select>
        </label>
      )}

      {dataError && (
        <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {dataError}
        </p>
      )}

      <div className="grid grid-cols-3 gap-2">
        <SummaryCard label="Total Spent" value={formatINR(spentPaise)} tone="rose" />
        <SummaryCard label="Total Income" value={formatINR(incomePaise)} tone="emerald" />
        <SummaryCard label="Net Saved" value={formatINR(incomePaise - spentPaise)} tone="blue" />
      </div>

      <div className="mb-3 mt-8 flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-slate-900">Category budgets</h3>
        <button
          type="button"
          onClick={() => {
            setError(null)
            setNewCategoryOpen(true)
          }}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
        >
          <Plus aria-hidden="true" size={16} /> Add Category
        </button>
      </div>
      {loading && <p className="mb-2 text-xs text-slate-500">Updating transactions…</p>}
      {expenseCategories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
          No expense categories yet.
        </p>
      ) : (
        <div className="space-y-3">
          {expenseCategories.map((category) => {
            const categorySpentPaise = filteredTransactions
              .filter((transaction) =>
                transaction.type === 'EXPENSE' && transaction.categoryId === category.id,
              )
              .reduce((total, transaction) => total + transaction.amountPaise, 0)
            const monthlyLimitPaise = category.monthlyLimitPaise ?? 0
            const percentage = monthlyLimitPaise > 0
              ? categorySpentPaise / monthlyLimitPaise * 100
              : 0
            const progressColor = percentage < 75
              ? 'bg-emerald-500'
              : percentage <= 95
                ? 'bg-amber-500'
                : 'bg-rose-500'
            return (
              <article key={category.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="truncate text-sm font-semibold text-slate-900">{category.name}</h4>
                    <p className="mt-1 text-xs tabular-nums text-slate-500">
                      {formatINR(categorySpentPaise)} spent / {monthlyLimitPaise > 0 ? formatINR(monthlyLimitPaise) : 'No limit set'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openBudgetEditor(category)}
                    className="min-h-8 shrink-0 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Edit Budget
                  </button>
                </div>
                <div
                  className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-label={`${category.name} budget used`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round(percentage))}
                >
                  <div
                    className={`h-full rounded-full transition-all ${progressColor}`}
                    style={{ width: `${Math.min(100, percentage)}%` }}
                  />
                </div>
                {monthlyLimitPaise > 0 && (
                  <p className="mt-1 text-right text-[11px] text-slate-500">{Math.round(percentage)}% used</p>
                )}
              </article>
            )
          })}
        </div>
      )}

      {(error || notice) && (
        <p role={error ? 'alert' : 'status'} className={`mt-4 rounded-lg px-3 py-2 text-sm ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {error || notice}
        </p>
      )}

      {editingCategory && (
        <Modal title={`Edit ${editingCategory.name} budget`} onClose={() => setEditingCategory(null)}>
          <form onSubmit={(event) => void saveBudget(event)} className="space-y-4">
            <label className="block text-xs font-medium text-slate-500">
              Monthly limit (₹)
              <input autoFocus required inputMode="decimal" value={budgetInput} onChange={(event) => setBudgetInput(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-lg text-slate-900" />
            </label>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={saving} className="min-h-11 w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300">
              {saving ? 'Saving…' : 'Save Budget'}
            </button>
          </form>
        </Modal>
      )}

      {newCategoryOpen && (
        <Modal title="Add expense category" onClose={() => setNewCategoryOpen(false)}>
          <form onSubmit={(event) => void saveCategory(event)} className="space-y-4">
            <label className="block text-xs font-medium text-slate-500">
              Category name
              <input autoFocus required maxLength={40} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900" />
            </label>
            <label className="block text-xs font-medium text-slate-500">
              Monthly limit (₹)
              <input required inputMode="decimal" value={newCategoryBudget} onChange={(event) => setNewCategoryBudget(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900" />
            </label>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={saving} className="min-h-11 w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300">
              {saving ? 'Adding…' : 'Add Category'}
            </button>
          </form>
        </Modal>
      )}
    </section>
  )
}

function SummaryCard({ label, value, tone }: { label: string; value: string; tone: 'rose' | 'emerald' | 'blue' }) {
  const textColor = tone === 'rose' ? 'text-rose-700' : tone === 'emerald' ? 'text-emerald-700' : 'text-blue-700'
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3">
      <p className="truncate text-[11px] font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-sm font-bold tabular-nums ${textColor}`}>{value}</p>
    </article>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4">
      <section role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X aria-hidden="true" size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
