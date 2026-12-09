import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { collection, doc, onSnapshot, query, updateDoc, where, writeBatch } from 'firebase/firestore'
import { Plus, Repeat, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { db } from '../lib/firebase'
import { copyLegacyCategoryBudgets, getCategoryBudgetDocumentId } from '../lib/budgets'
import { getCategoryIconName } from '../lib/categoryIcons'
import { formatINR, rupeesToPaise } from '../lib/format'
import { TransactionUserFilter } from './TransactionUserFilter'
import type { Category, CategoryBudget, EntryFilterMode, Transaction } from '../types/finance'
import { RecurringBillsManager } from './RecurringBillsManager'

interface BudgetSnapshot {
  ownerEmail: string | null
  budgets: CategoryBudget[]
  ready: boolean
  error: string | null
}

interface BudgetTabProps {
  categories: Category[]
  transactions: Transaction[]
  monthKey: string
  loading: boolean
  dataError: string | null
  filterMode: EntryFilterMode
  onFilterModeChange: (mode: EntryFilterMode) => void
  allowedEmails: string[]
  personEmail: string
  onPersonChange: (email: string) => void
}

export function BudgetTab({
  categories,
  transactions,
  monthKey,
  loading,
  dataError,
  filterMode,
  onFilterModeChange,
  allowedEmails,
  personEmail,
  onPersonChange,
}: BudgetTabProps) {
  const { user, activeWorkspaceId } = useAuth()
  const currentUserEmail = user?.email ?? null
  const selectedBudgetOwnerEmail = filterMode === 'self'
    ? currentUserEmail
    : filterMode === 'person'
      ? personEmail.toLowerCase() === currentUserEmail?.toLowerCase()
        ? currentUserEmail
        : personEmail
      : null
  const canEditSelectedBudget = Boolean(
    currentUserEmail
    && selectedBudgetOwnerEmail?.toLowerCase() === currentUserEmail.toLowerCase(),
  )
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [newCategoryOpen, setNewCategoryOpen] = useState(false)
  const [recurringOpen, setRecurringOpen] = useState(false)
  const [budgetInput, setBudgetInput] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [editingCategoryName, setEditingCategoryName] = useState('')
  const [newCategoryBudget, setNewCategoryBudget] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [budgetSnapshot, setBudgetSnapshot] = useState<BudgetSnapshot>({
    ownerEmail: null,
    budgets: [],
    ready: false,
    error: null,
  })
  const [budgetMigration, setBudgetMigration] = useState<{
    ownerEmail: string | null
    error: string | null
  }>({ ownerEmail: null, error: null })
  const migrationStartedFor = useRef<string | null>(null)

  useEffect(() => {
    if (!selectedBudgetOwnerEmail || !activeWorkspaceId) return
    return onSnapshot(
      query(
        collection(db, 'workspaces', activeWorkspaceId, 'category_budgets'),
        where('loggedByEmail', '==', selectedBudgetOwnerEmail),
      ),
      (snapshot) => {
        const budgets = snapshot.docs.map((budgetDoc) => {
          const data = budgetDoc.data()
          return {
            id: budgetDoc.id,
            categoryId: String(data.categoryId ?? ''),
            loggedByEmail: String(data.loggedByEmail ?? ''),
            monthlyLimitPaise: Number(data.monthlyLimitPaise ?? 0),
          }
        })
        setBudgetSnapshot({
          ownerEmail: selectedBudgetOwnerEmail,
          budgets,
          ready: true,
          error: null,
        })
      },
      (snapshotError) => {
        setBudgetSnapshot({
          ownerEmail: selectedBudgetOwnerEmail,
          budgets: [],
          ready: true,
          error: snapshotError.message,
        })
      },
    )
  }, [selectedBudgetOwnerEmail, activeWorkspaceId])

  useEffect(() => {
    const categoryBudgetKey = categories
      .map((category) => `${category.id}:${category.monthlyLimitPaise ?? ''}`)
      .sort()
      .join('|')
    const migrationKey = `${currentUserEmail ?? ''}:${categoryBudgetKey}`
    if (
      loading
      || !currentUserEmail
      || migrationStartedFor.current === migrationKey
    ) {
      return
    }

    migrationStartedFor.current = migrationKey
    let active = true
    if (!activeWorkspaceId) return
    void copyLegacyCategoryBudgets(categories, currentUserEmail, activeWorkspaceId)
      .then(() => {
        if (active) setBudgetMigration({ ownerEmail: currentUserEmail, error: null })
      })
      .catch((migrationError: unknown) => {
        if (active) {
          setBudgetMigration({
            ownerEmail: currentUserEmail,
            error: migrationError instanceof Error
              ? migrationError.message
              : 'Could not copy existing category budgets to your account.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [categories, currentUserEmail, loading, activeWorkspaceId])

  const budgetsReady = Boolean(
    selectedBudgetOwnerEmail
    && budgetSnapshot.ownerEmail === selectedBudgetOwnerEmail
    && budgetSnapshot.ready,
  )
  const canManageBudgets = canEditSelectedBudget && budgetsReady && !budgetSnapshot.error
  const selectedBudgets = budgetsReady ? budgetSnapshot.budgets : []
  const selectedBudgetError = budgetsReady ? budgetSnapshot.error : null
  const budgetMigrationError = budgetMigration.ownerEmail === currentUserEmail
    ? budgetMigration.error
    : null

  const spentPaise = transactions
    .filter((transaction) => transaction.type === 'EXPENSE')
    .reduce((total, transaction) => total + transaction.amountPaise, 0)
  const incomePaise = transactions
    .filter((transaction) => transaction.type === 'INCOME')
    .reduce((total, transaction) => total + transaction.amountPaise, 0)
  const expenseCategories = categories.filter(
    (category) => category.type === 'expense' && category.isActive !== false,
  )
  const incomeCategories = categories.filter(
    (category) => category.type === 'income' && category.isActive !== false,
  )

  if (recurringOpen) {
    return <RecurringBillsManager categories={categories} onBack={() => setRecurringOpen(false)} />
  }

  function openCategoryEditor(category: Category) {
    if (category.type === 'expense' && !canManageBudgets) return
    setEditingCategory(category)
    setEditingCategoryName(category.name)
    const categoryBudget = selectedBudgets.find((budget) => budget.categoryId === category.id)
    setBudgetInput(categoryBudget ? String(categoryBudget.monthlyLimitPaise / 100) : '')
    setError(null)
  }

  async function saveCategoryChanges(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingCategory) return
    setError(null)
    const trimmedName = editingCategoryName.trim()
    if (!trimmedName) {
      setError('Enter a category name.')
      return
    }
    if (categories.some((category) =>
      category.id !== editingCategory.id
      && category.type === editingCategory.type
      && category.name.toLowerCase() === trimmedName.toLowerCase(),
    )) {
      setError('A category with this name already exists.')
      return
    }

    const shouldUpdateBudget = editingCategory.type === 'expense'
    if (shouldUpdateBudget && (!canManageBudgets || !currentUserEmail)) {
      setError('Select your own budget to edit its monthly limit.')
      return
    }

    let monthlyLimitPaise: number | null = null
    if (shouldUpdateBudget) {
      try {
        monthlyLimitPaise = rupeesToPaise(budgetInput)
      } catch (validationError: unknown) {
        setError(validationError instanceof Error ? validationError.message : 'Enter a valid budget.')
        return
      }
    }

    setSaving(true)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      const batch = writeBatch(db)
      let hasChanges = false
      if (trimmedName !== editingCategory.name) {
        batch.update(doc(db, 'workspaces', activeWorkspaceId, 'categories', editingCategory.id), { name: trimmedName })
        hasChanges = true
      }
      if (shouldUpdateBudget && monthlyLimitPaise !== null && currentUserEmail) {
        const budgetRef = doc(
          db,
          'workspaces',
          activeWorkspaceId,
          'category_budgets',
          getCategoryBudgetDocumentId(currentUserEmail, editingCategory.id),
        )
        batch.set(budgetRef, {
          categoryId: editingCategory.id,
          loggedByEmail: currentUserEmail,
          monthlyLimitPaise,
        })
        hasChanges = true
      }
      if (hasChanges) await batch.commit()
      setEditingCategory(null)
      setNotice(shouldUpdateBudget ? 'Personal budget updated' : 'Category name updated')
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not update this budget.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteCategory(category: Category) {
    if (!currentUserEmail || !canManageBudgets) {
      setError('Select your own budget to delete a category.')
      return
    }
    if (!window.confirm(
      `Delete "${category.name}"? It will be hidden from new entries, but existing transactions will keep it.`,
    )) {
      return
    }

    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'categories', category.id), { isActive: false })
      setNotice(`${category.name} category deleted`)
    } catch (deleteError: unknown) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this category.')
    } finally {
      setSaving(false)
    }
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!currentUserEmail || !canManageBudgets) {
      setError('Select your own budget to add a category and set its limit.')
      return
    }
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
    const archivedCategory = categories.find(
      (category) =>
        category.type === 'expense'
        && category.isActive === false
        && category.name.toLowerCase() === trimmedName.toLowerCase(),
    )
    if (categories.some((category) =>
      category.name.toLowerCase() === trimmedName.toLowerCase()
      && category.id !== archivedCategory?.id,
    )) {
      setError('A category with this name already exists.')
      return
    }

    setSaving(true)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      const sortOrder = archivedCategory?.sortOrder
        ?? Math.max(-1, ...categories.map((category) => category.sortOrder)) + 1
      const categoryRef = archivedCategory
        ? doc(db, 'workspaces', activeWorkspaceId, 'categories', archivedCategory.id)
        : doc(collection(db, 'workspaces', activeWorkspaceId, 'categories'))
      const budgetRef = doc(
        db,
        'workspaces',
        activeWorkspaceId,
        'category_budgets',
        getCategoryBudgetDocumentId(currentUserEmail, categoryRef.id),
      )
      const batch = writeBatch(db)
      if (archivedCategory) {
        batch.update(categoryRef, {
          name: trimmedName,
          icon: getCategoryIconName(trimmedName),
          isActive: true,
        })
      } else {
        batch.set(categoryRef, {
          name: trimmedName,
          type: 'expense',
          color: 'slate',
          icon: getCategoryIconName(trimmedName),
          sortOrder,
        })
      }
      batch.set(budgetRef, {
        categoryId: categoryRef.id,
        loggedByEmail: currentUserEmail,
        monthlyLimitPaise,
      })
      await batch.commit()
      setCategoryName('')
      setNewCategoryBudget('')
      setNewCategoryOpen(false)
      setNotice(archivedCategory ? 'Category restored' : 'Category added')
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not add this category.')
    } finally {
      setSaving(false)
    }
  }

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

      <TransactionUserFilter
        label="Show budget for"
        mode={filterMode}
        onModeChange={onFilterModeChange}
        allowedEmails={allowedEmails}
        personEmail={personEmail}
        onPersonChange={onPersonChange}
      />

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
        {canManageBudgets && (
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
        )}
      </div>
      {filterMode === 'person' && !canEditSelectedBudget && (
        <p className="mb-3 text-xs text-slate-500">Viewing another household member’s budgets (read-only).</p>
      )}
      {loading && <p className="mb-2 text-xs text-slate-500">Updating transactions…</p>}
      {budgetMigrationError && (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Could not copy existing budgets to your account: {budgetMigrationError}
        </p>
      )}
      {selectedBudgetError && (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          Could not load this person’s budgets: {selectedBudgetError}
        </p>
      )}
      {filterMode === 'all' ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-6 text-center text-sm text-slate-500">
          Choose My entries or Specific person to view category budgets. All users keeps the totals above but hides personal budgets.
        </p>
      ) : !budgetsReady ? (
        <p className="rounded-2xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
          Loading personal budgets…
        </p>
      ) : expenseCategories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
          No expense categories yet.
        </p>
      ) : (
        <div className="space-y-3">
          {expenseCategories.map((category) => {
            const categorySpentPaise = transactions
              .filter((transaction) =>
                transaction.type === 'EXPENSE' && transaction.categoryId === category.id,
              )
              .reduce((total, transaction) => total + transaction.amountPaise, 0)
            const monthlyLimitPaise = selectedBudgets.find(
              (budget) => budget.categoryId === category.id,
            )?.monthlyLimitPaise ?? 0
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
                  <div className="flex shrink-0 items-center gap-1">
                    {canEditSelectedBudget && (
                      <>
                        <button
                          type="button"
                          onClick={() => openCategoryEditor(category)}
                          className="min-h-8 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                          disabled={!canManageBudgets || saving}
                        >
                          Edit Category
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteCategory(category)}
                          aria-label={`Delete ${category.name} category`}
                          className="min-h-8 rounded-lg px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          disabled={!canManageBudgets || saving}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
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

      {incomeCategories.length > 0 && (
        <section className="mt-8" aria-labelledby="income-categories-heading">
          <h3 id="income-categories-heading" className="mb-3 text-lg font-semibold text-slate-900">
            Income categories
          </h3>
          <div className="space-y-2">
            {incomeCategories.map((category) => (
              <article
                key={category.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
              >
                <p className="truncate text-sm font-medium text-slate-800">{category.name}</p>
                {canEditSelectedBudget && (
                  <button
                    type="button"
                    onClick={() => void deleteCategory(category)}
                    aria-label={`Delete ${category.name} category`}
                    className="min-h-9 shrink-0 rounded-lg px-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    disabled={!canManageBudgets || saving}
                  >
                    Delete
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {(error || notice) && (
        <p role={error ? 'alert' : 'status'} className={`mt-4 rounded-lg px-3 py-2 text-sm ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {error || notice}
        </p>
      )}

      {editingCategory && (
        <Modal
          title={`Edit ${editingCategory.name}`}
          onClose={() => setEditingCategory(null)}
        >
          <form onSubmit={(event) => void saveCategoryChanges(event)} className="space-y-4">
            <label className="block text-xs font-medium text-slate-500">
              Category name
              <input
                autoFocus
                required
                maxLength={40}
                value={editingCategoryName}
                onChange={(event) => setEditingCategoryName(event.target.value)}
                className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900"
              />
            </label>
            {editingCategory.type === 'expense' && (
              <label className="block text-xs font-medium text-slate-500">
                Monthly limit (₹)
                <input required inputMode="decimal" value={budgetInput} onChange={(event) => setBudgetInput(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-lg text-slate-900" />
              </label>
            )}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={saving} className="min-h-11 w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300">
              {saving ? 'Saving…' : 'Save Category'}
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
