import {
  Briefcase,
  Car,
  CircleDollarSign,
  CreditCard,
  Heart,
  Home,
  IndianRupee,
  Landmark,
  MoreHorizontal,
  Plus,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../context/useAuth'
import { getCategoryIconName } from '../lib/categoryIcons'
import { db } from '../lib/firebase'
import { formatINR, getMonthKey, getTodayDateStr, rupeesToPaise } from '../lib/format'
import { TransactionHistoryPage } from './TransactionHistoryPage'
import { ReviewAndCategorizeModal } from './ReviewAndCategorizeModal'
import type {
  Category,
  EntryFilterMode,
  PaymentMode,
  Transaction,
  TransactionType,
} from '../types/finance'

const categoryIcons: Record<string, LucideIcon> = {
  ShoppingBasket,
  Utensils,
  Car,
  Home,
  Heart,
  ShoppingBag,
  MoreHorizontal,
  Briefcase,
  CircleDollarSign,
  CreditCard,
  IndianRupee,
  Landmark,
  Receipt: IndianRupee,
}

const paymentModes: PaymentMode[] = ['UPI', 'CARD', 'CASH']
const recentEntriesLimit = 10

function defaultTransactionDate(monthKey: string): string {
  const today = getTodayDateStr()
  return getMonthKey(today) === monthKey ? today : `${monthKey}-01`
}

function isNeedsReviewCategory(category: Category): boolean {
  return category.name.trim().toLowerCase() === 'needs review'
    || category.id.trim().toLowerCase().replace(/_/g, '-') === 'needs-review'
}

function isNeedsReviewTransaction(
  transaction: Transaction,
  categories: Category[],
): boolean {
  const category = categories.find((item) => item.id === transaction.categoryId)
  return (category ? isNeedsReviewCategory(category) : false)
    || transaction.categoryId.trim().toLowerCase().replace(/_/g, '-') === 'needs-review'
}

interface QuickAddTabProps {
  categories: Category[]
  transactions: Transaction[]
  monthKey: string
  loading: boolean
  dataError: string | null
  seedError: string | null
  filterMode: EntryFilterMode
  onFilterModeChange: (mode: EntryFilterMode) => void
  allowedEmails: string[]
  personEmail: string
  onPersonChange: (email: string) => void
}

interface TransactionGroup {
  date: string
  transactions: Transaction[]
}

export function QuickAddTab({
  categories,
  transactions,
  monthKey,
  loading,
  dataError,
  seedError,
  filterMode,
  onFilterModeChange,
  allowedEmails,
  personEmail,
  onPersonChange,
}: QuickAddTabProps) {
  const { user, activeWorkspaceId, memberCount } = useAuth()
  const [type, setType] = useState<TransactionType>('expense')
  const [amount, setAmount] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI')
  const [note, setNote] = useState('')
  const [txnDate, setTxnDate] = useState(() => defaultTransactionDate(monthKey))
  const [newCategoryOpen, setNewCategoryOpen] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categorySaving, setCategorySaving] = useState(false)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [pendingCategory, setPendingCategory] = useState<Category | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const previousMonthKey = useRef(monthKey)

  const categoriesWithPending = useMemo(
    () => pendingCategory && !categories.some((category) => category.id === pendingCategory.id)
      ? [...categories, pendingCategory]
      : categories,
    [categories, pendingCategory],
  )
  const availableCategories = useMemo(
    () => categoriesWithPending.filter(
      (category) =>
        category.type === type
        && (category.isActive !== false || category.id === editingTransaction?.categoryId),
    ),
    [categoriesWithPending, editingTransaction?.categoryId, type],
  )
  const selectedCategory = availableCategories.find((category) => category.id === selectedCategoryId)
    ?? (editingTransaction ? undefined : availableCategories[0])

  useEffect(() => {
    if (!toast) return
    const timeoutId = window.setTimeout(() => setToast(null), 2800)
    return () => window.clearTimeout(timeoutId)
  }, [toast])

  useEffect(() => {
    if (previousMonthKey.current === monthKey) return
    previousMonthKey.current = monthKey
    setTxnDate(defaultTransactionDate(monthKey))
  }, [monthKey])

  const recentTransactions = useMemo(
    () => transactions.filter((transaction) =>
      transaction.loggedByEmail.toLowerCase() === user?.email?.toLowerCase(),
    ),
    [transactions, user?.email],
  )

  const needsReviewTransactions = useMemo(
    () => transactions.filter((transaction) =>
      isNeedsReviewTransaction(transaction, categories),
    ),
    [categories, transactions],
  )

  const transactionGroups = useMemo<TransactionGroup[]>(() => {
    const groups = new Map<string, Transaction[]>()
    for (const transaction of recentTransactions.slice(0, recentEntriesLimit)) {
      const group = groups.get(transaction.txnDate) ?? []
      group.push(transaction)
      groups.set(transaction.txnDate, group)
    }
    return Array.from(groups, ([date, groupedTransactions]) => ({
      date,
      transactions: groupedTransactions,
    }))
  }, [recentTransactions])

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newCategoryName.trim()
    if (!name) {
      setCategoryError('Enter a category name.')
      return
    }
    const matchesName = (category: Category) =>
      category.type === type && category.name.toLowerCase() === name.toLowerCase()
    if (categories.some((category) => matchesName(category) && category.isActive !== false)) {
      setCategoryError('A category with this name already exists.')
      return
    }
    const archivedCategory = categories.find(
      (category) => matchesName(category) && category.isActive === false,
    )

    setCategorySaving(true)
    setCategoryError(null)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      const icon = getCategoryIconName(name)
      const sortOrder = archivedCategory?.sortOrder
        ?? Math.max(-1, ...categories.map((category) => category.sortOrder)) + 1
      const categoryRef = archivedCategory
        ? doc(db, 'workspaces', activeWorkspaceId!, 'categories', archivedCategory.id)
        : await addDoc(collection(db, 'workspaces', activeWorkspaceId!, 'categories'), {
            name,
            type,
            color: 'slate',
            icon,
            sortOrder,
          })
      if (archivedCategory) {
        await updateDoc(categoryRef, { name, icon, isActive: true })
      }
      setPendingCategory({
        id: categoryRef.id,
        name,
        type,
        color: archivedCategory?.color ?? 'slate',
        icon,
        sortOrder,
        isActive: true,
      })
      setSelectedCategoryId(categoryRef.id)
      setNewCategoryName('')
      setNewCategoryOpen(false)
      setToast(`${name} category ${archivedCategory ? 'restored' : 'added'}`)
    } catch (error: unknown) {
      setCategoryError(error instanceof Error ? error.message : 'Could not add this category.')
    } finally {
      setCategorySaving(false)
    }
  }

  function startEditingTransaction(transaction: Transaction) {
    if (transaction.type !== 'EXPENSE' || transaction.loggedByEmail !== user?.email) return

    setEditingTransaction(transaction)
    setType('expense')
    setAmount(String(transaction.amountPaise / 100))
    setSelectedCategoryId(transaction.categoryId)
    setPaymentMode(transaction.paymentMode)
    setNote(transaction.note ?? '')
    setTxnDate(transaction.txnDate)
    setFormError(null)
    setToast(null)
    setHistoryOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelEditingTransaction() {
    setEditingTransaction(null)
    setAmount('')
    setNote('')
    setTxnDate(defaultTransactionDate(monthKey))
    setFormError(null)
  }

  async function saveTransaction() {
    setFormError(null)
    setToast(null)
    if (!selectedCategory) {
      setFormError('Choose a category before saving.')
      return
    }
    if (!user?.email) {
      setFormError('Your account email is unavailable. Sign in again to continue.')
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(txnDate) || Number.isNaN(Date.parse(`${txnDate}T00:00:00`))) {
      setFormError('Choose a valid transaction date.')
      return
    }

    let amountPaise: number
    try {
      amountPaise = rupeesToPaise(amount)
    } catch (error: unknown) {
      setFormError(error instanceof Error ? error.message : 'Enter a valid amount.')
      return
    }

    setSaving(true)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      const transactionData = {
        amountPaise,
        txnDate,
        monthKey: getMonthKey(txnDate),
        categoryId: selectedCategory.id,
        type: editingTransaction || type === 'expense' ? 'EXPENSE' : 'INCOME',
        paymentMode,
        note: note.trim(),
      }
      if (editingTransaction) {
        if (
          editingTransaction.type !== 'EXPENSE'
          || editingTransaction.loggedByEmail !== user.email
        ) {
          setFormError('Only your own expenses can be edited.')
          return
        }
        await updateDoc(doc(db, 'workspaces', activeWorkspaceId!, 'transactions', editingTransaction.id), transactionData)
      } else {
        await addDoc(collection(db, 'workspaces', activeWorkspaceId!, 'transactions'), {
          ...transactionData,
          loggedByEmail: user.email,
          loggedByName: user.displayName?.trim() || user.email.trim(),
          scope: memberCount <= 1 ? 'PERSONAL' : 'SHARED',
          createdAt: serverTimestamp(),
        })
      }
      const savedType = editingTransaction ? 'Expense' : type === 'expense' ? 'Expense' : 'Income'
      setEditingTransaction(null)
      setAmount('')
      setNote('')
      setTxnDate(defaultTransactionDate(monthKey))
      setFormError(null)
      setToast(editingTransaction ? `${savedType} updated` : `${savedType} saved`)
    } catch (error: unknown) {
      setFormError(error instanceof Error ? error.message : 'Could not save this transaction.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteTransaction(transaction: Transaction) {
    if (transaction.loggedByEmail.toLowerCase() !== user?.email?.toLowerCase()) {
      setFormError('You can only delete your own entries.')
      return
    }
    const categoryName = categories.find((category) => category.id === transaction.categoryId)?.name
      ?? 'transaction'
    const confirmed = window.confirm(
      `Delete this ${categoryName.toLowerCase()} entry for ${formatINR(transaction.amountPaise)}?`,
    )
    if (!confirmed) return

    setDeletingId(transaction.id)
    setFormError(null)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId!, 'transactions', transaction.id))
      setToast('Entry deleted')
    } catch (error: unknown) {
      setFormError(error instanceof Error ? error.message : 'Could not delete this transaction.')
    } finally {
      setDeletingId(null)
    }
  }

  if (historyOpen) {
    return (
      <>
        <TransactionHistoryPage
          categories={categories}
          transactions={transactions}
          monthKey={monthKey}
          loading={loading}
          dataError={dataError}
          actionError={formError}
          filterMode={filterMode}
          onFilterModeChange={onFilterModeChange}
          allowedEmails={allowedEmails}
          personEmail={personEmail}
          onPersonChange={onPersonChange}
          currentUserEmail={user?.email ?? null}
          deletingId={deletingId}
          needsReviewCount={needsReviewTransactions.length}
          onOpenReview={() => setReviewOpen(true)}
          onBack={() => {
            onFilterModeChange('self')
            setHistoryOpen(false)
          }}
          onEdit={startEditingTransaction}
          onDelete={(transaction) => void deleteTransaction(transaction)}
        />
        <ReviewAndCategorizeModal
          open={reviewOpen}
          transactions={needsReviewTransactions}
          categories={categories}
          activeWorkspaceId={activeWorkspaceId}
          onClose={() => setReviewOpen(false)}
        />
      </>
    )
  }

  return (
    <section className="pb-24">
      {needsReviewTransactions.length > 0 && (
        <button
          type="button"
          onClick={() => setReviewOpen(true)}
          className="mb-4 flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 text-left text-sm font-semibold text-amber-900 hover:bg-amber-100"
        >
          <span>Needs Review ({needsReviewTransactions.length})</span>
          <span className="rounded-full bg-amber-200 px-2 py-1 text-xs">Organize</span>
        </button>
      )}
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-slate-900 sm:text-2xl">
          {editingTransaction ? 'Edit expense' : 'Add transaction'}
        </h2>
        <label htmlFor="transaction-date" className="shrink-0">
          <input
            id="transaction-date"
            type="date"
            aria-label="Transaction date"
            value={txnDate}
            onChange={(event) => setTxnDate(event.target.value)}
            className="min-h-11 w-[132px] rounded-xl border border-slate-200 px-2 text-xs text-slate-800 outline-none focus:border-blue-500"
          />
        </label>
      </div>

      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        {editingTransaction ? (
          <p className="rounded-xl bg-blue-50 px-3 py-2 text-sm font-medium text-blue-800">
            Updating your expense entry
          </p>
        ) : (
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="group" aria-label="Transaction type">
            {(['expense', 'income'] as const).map((transactionType) => (
              <button
                key={transactionType}
                type="button"
                aria-pressed={type === transactionType}
                onClick={() => setType(transactionType)}
                className={`min-h-11 rounded-lg text-sm font-semibold capitalize transition ${
                  type === transactionType
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {transactionType}
              </button>
            ))}
          </div>
        )}

        <label htmlFor="transaction-amount" className="mt-5 block text-center text-xs font-medium text-slate-500">
          Amount
        </label>
        <div className="mt-1 flex items-center justify-center gap-2">
          <span aria-hidden="true" className="text-3xl font-semibold text-slate-400">₹</span>
          <input
            id="transaction-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-describedby={formError ? 'transaction-error' : undefined}
            className="w-48 border-0 bg-transparent py-2 text-center text-4xl font-semibold tabular-nums text-slate-900 outline-none placeholder:text-slate-300 focus:ring-0"
          />
        </div>

        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-slate-500">Category</p>
          {availableCategories.length === 0 && loading ? (
            <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">
              Loading categories…
            </p>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {availableCategories.map((category) => {
                const Icon = categoryIcons[category.icon] ?? Tag
                const selected = category.id === selectedCategory?.id
                const needsReviewCount = isNeedsReviewCategory(category)
                  ? needsReviewTransactions.length
                  : 0
                return (
                  <button
                    key={category.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedCategoryId(category.id)}
                    className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition ${
                      selected
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon aria-hidden="true" size={20} />
                    <span className="text-[11px] leading-tight">{category.name}</span>
                    {needsReviewCount > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                        {needsReviewCount}
                      </span>
                    )}
                  </button>
                )
              })}
              <button
                type="button"
                onClick={() => {
                  setCategoryError(null)
                  setNewCategoryName('')
                  setNewCategoryOpen(true)
                }}
                className="flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 px-1 py-2 text-center text-slate-500 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700"
              >
                <Plus aria-hidden="true" size={20} />
                <span className="text-[11px] leading-tight">Add category</span>
              </button>
            </div>
          )}
        </div>

        <PillSelector
          label="Payment mode"
          options={paymentModes}
          selected={paymentMode}
          onSelect={setPaymentMode}
        />
        <label className="mt-3 block text-xs font-medium text-slate-500">
          Note
          <input
            type="text"
            maxLength={120}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional note"
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-blue-500"
          />
        </label>

        {formError && (
          <p id="transaction-error" role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {formError}
          </p>
        )}
        {(seedError || dataError) && (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {seedError || dataError}
          </p>
        )}
        <button
          type="button"
          disabled={saving || availableCategories.length === 0}
          onClick={() => void saveTransaction()}
          className="mt-4 min-h-12 w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {saving ? 'Saving…' : editingTransaction ? 'Save changes' : `Save ${type === 'expense' ? 'Expense' : 'Income'}`}
        </button>
        {editingTransaction && (
          <button
            type="button"
            disabled={saving}
            onClick={cancelEditingTransaction}
            className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            Cancel editing
          </button>
        )}
      </div>

      {toast && (
        <p role="status" aria-live="polite" className="fixed bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg">
          {toast}
        </p>
      )}

      <ReviewAndCategorizeModal
        open={reviewOpen}
        transactions={needsReviewTransactions}
        categories={categories}
        activeWorkspaceId={activeWorkspaceId}
        onClose={() => setReviewOpen(false)}
      />

      {newCategoryOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-category-title"
            className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl"
          >
            <h3 id="add-category-title" className="mb-4 text-lg font-semibold text-slate-900">
              Add {type} category
            </h3>
            <form onSubmit={(event) => void addCategory(event)} className="space-y-4">
              <label className="block text-xs font-medium text-slate-500">
                Category name
                <input
                  autoFocus
                  required
                  maxLength={40}
                  value={newCategoryName}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                  placeholder="e.g. Pet care"
                  className="mt-1 min-h-12 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-900 outline-none focus:border-blue-500"
                />
              </label>
              {categoryError && (
                <p role="alert" className="text-sm text-rose-700">{categoryError}</p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNewCategoryOpen(false)}
                  className="min-h-11 flex-1 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={categorySaving}
                  className="min-h-11 flex-1 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300"
                >
                  {categorySaving ? 'Adding…' : 'Add Category'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <section className="mt-8" aria-labelledby="recent-entries-heading">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 id="recent-entries-heading" className="text-lg font-semibold text-slate-900">Recent Entries</h3>
          {recentTransactions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onFilterModeChange('self')
                setHistoryOpen(true)
              }}
              className="min-h-9 shrink-0 rounded-lg px-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              View monthly list
            </button>
          )}
          {loading && <span className="text-xs text-slate-500">Updating…</span>}
        </div>
        {dataError ? (
          <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{dataError}</p>
        ) : transactionGroups.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
            No entries for this month yet.
          </p>
        ) : (
          <div className="space-y-3">
            {transactionGroups.map((group) => (
              <div key={group.date}>
                <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {formatDate(group.date)}
                </h4>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {group.transactions.map((transaction) => {
                    const category = categories.find((item) => item.id === transaction.categoryId)
                    const Icon = category ? categoryIcons[category.icon] ?? Tag : Tag
                    return (
                      <article
                        key={transaction.id}
                        className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2 last:border-b-0"
                      >
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                          <Icon aria-hidden="true" size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {category?.name ?? 'Unknown category'}
                          </p>
                          {transaction.note && (
                            <p className="truncate text-[11px] text-slate-500">{transaction.note}</p>
                          )}
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">
                            {transaction.loggedByName || transaction.loggedByEmail} · {transaction.paymentMode}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <span className={`text-xs font-semibold tabular-nums ${
                            transaction.type === 'INCOME' ? 'text-emerald-700' : 'text-slate-900'
                          }`}>
                            {transaction.type === 'INCOME' ? '+' : '−'}{formatINR(transaction.amountPaise)}
                          </span>
                          <button
                            type="button"
                            disabled={deletingId === transaction.id}
                            onClick={() => void deleteTransaction(transaction)}
                            className="min-h-7 rounded px-1.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                            aria-label={`Delete ${category?.name ?? 'transaction'} entry`}
                          >
                            {deletingId === transaction.id ? 'Deleting…' : 'Delete'}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}

interface PillSelectorProps<Option extends string> {
  label: string
  options: readonly Option[]
  selected: Option
  onSelect: (option: Option) => void
}

function PillSelector<Option extends string>({
  label,
  options,
  selected,
  onSelect,
}: PillSelectorProps<Option>) {
  return (
    <fieldset className="mt-4">
      <legend className="mb-2 text-xs font-medium text-slate-500">{label}</legend>
      <div className="flex gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={selected === option}
            onClick={() => onSelect(option)}
            className={`min-h-10 flex-1 rounded-full border px-3 text-xs font-semibold transition ${
              selected === option
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function formatDate(dateString: string): string {
  const date = new Date(`${dateString}T00:00:00`)
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}
