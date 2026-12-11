import { useRef, useState, type TouchEvent } from 'react'
import { ArrowLeft, ArrowRight, Pencil, Trash2 } from 'lucide-react'
import { formatINR } from '../lib/format'
import { TransactionUserFilter } from './TransactionUserFilter'
import type { Category, EntryFilterMode, Transaction } from '../types/finance'

const pageSize = 10

interface TransactionHistoryPageProps {
  categories: Category[]
  transactions: Transaction[]
  monthKey: string
  loading: boolean
  dataError: string | null
  actionError: string | null
  filterMode: EntryFilterMode
  onFilterModeChange: (mode: EntryFilterMode) => void
  allowedEmails: string[]
  personEmail: string
  onPersonChange: (email: string) => void
  currentUserEmail: string | null
  deletingId: string | null
  needsReviewCount: number
  onOpenReview: () => void
  onBack: () => void
  onEdit: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
}

interface PageState {
  filterKey: string
  pageIndex: number
}

export function TransactionHistoryPage({
  categories,
  transactions,
  monthKey,
  loading,
  dataError,
  actionError,
  filterMode,
  onFilterModeChange,
  allowedEmails,
  personEmail,
  onPersonChange,
  currentUserEmail,
  deletingId,
  needsReviewCount,
  onOpenReview,
  onBack,
  onEdit,
  onDelete,
}: TransactionHistoryPageProps) {
  const [pageState, setPageState] = useState<PageState>({ filterKey: '', pageIndex: 0 })
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const filterKey = `${monthKey}:${filterMode}:${personEmail}`
  const pageCount = Math.max(1, Math.ceil(transactions.length / pageSize))
  const pageIndex = Math.min(
    pageState.filterKey === filterKey ? pageState.pageIndex : 0,
    pageCount - 1,
  )
  const visibleTransactions = transactions.slice(
    pageIndex * pageSize,
    (pageIndex + 1) * pageSize,
  )
  const visibleGroups: { date: string; transactions: Transaction[] }[] = []
  for (const transaction of visibleTransactions) {
    const lastGroup = visibleGroups[visibleGroups.length - 1]
    if (lastGroup?.date === transaction.txnDate) {
      lastGroup.transactions.push(transaction)
    } else {
      visibleGroups.push({ date: transaction.txnDate, transactions: [transaction] })
    }
  }
  const firstItem = transactions.length === 0 ? 0 : pageIndex * pageSize + 1
  const lastItem = Math.min((pageIndex + 1) * pageSize, transactions.length)

  function changePage(nextPage: number) {
    const boundedPage = Math.max(0, Math.min(nextPage, pageCount - 1))
    setPageState({ filterKey, pageIndex: boundedPage })
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    const touch = event.changedTouches[0]
    touchStart.current = { x: touch.clientX, y: touch.clientY }
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current
    touchStart.current = null
    const touch = event.changedTouches[0]
    if (!start || !touch) return

    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaX) < 55 || Math.abs(deltaX) <= Math.abs(deltaY)) return
    changePage(pageIndex + (deltaX < 0 ? 1 : -1))
  }

  return (
    <section>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-600"
      >
        <ArrowLeft aria-hidden="true" size={17} /> Add transaction
      </button>
      <div className="mb-4">
        <p className="text-sm font-medium text-slate-500">{monthKey}</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Transactions</h2>
      </div>

      {needsReviewCount > 0 && (
        <button
          type="button"
          onClick={onOpenReview}
          className="mb-4 flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 text-left text-sm font-semibold text-amber-900"
        >
          <span>Needs Review ({needsReviewCount})</span>
          <span className="rounded-full bg-amber-200 px-2 py-1 text-xs">Organize</span>
        </button>
      )}

      <TransactionUserFilter
        mode={filterMode}
        onModeChange={onFilterModeChange}
        allowedEmails={allowedEmails}
        personEmail={personEmail}
        onPersonChange={onPersonChange}
      />

      <p className="mb-3 text-xs text-slate-500">
        {transactions.length} entries · Only your own expenses can be edited
      </p>
      {(dataError || actionError) && (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {actionError || dataError}
        </p>
      )}
      {loading && <p className="mb-3 text-xs text-slate-500">Updating transactions…</p>}

      {transactions.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
          No entries for this month yet.
        </p>
      ) : (
        <>
          <div
            className="overflow-x-auto rounded-xl border border-slate-200 bg-white touch-pan-y"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <table className="w-full table-fixed text-left">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="w-[56%] px-2 py-2">Entry</th>
                  <th scope="col" className="w-[25%] px-2 py-2 text-right">Amount</th>
                  <th scope="col" className="w-[19%] px-2 py-2 text-center">Actions</th>
                </tr>
              </thead>
              {visibleGroups.map((group) => (
                <tbody key={group.date}>
                  <tr className="border-b border-slate-100 bg-slate-50/70">
                    <th
                      scope="rowgroup"
                      colSpan={3}
                      className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600"
                    >
                      {formatDate(group.date)}
                    </th>
                  </tr>
                  {group.transactions.map((transaction) => {
                    const category = categories.find((item) => item.id === transaction.categoryId)
                    const isOwnTransaction = transaction.loggedByEmail.toLowerCase()
                      === currentUserEmail?.toLowerCase()
                    const canEdit = transaction.type === 'EXPENSE' && isOwnTransaction

                    return (
                      <tr key={transaction.id} className="border-b border-slate-100 last:border-b-0">
                        <td className="max-w-0 px-2 py-2">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {category?.name ?? 'Unknown category'}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">
                            {[transaction.note, transaction.paymentMode, transaction.loggedByName || transaction.loggedByEmail]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </td>
                        <td className={`whitespace-nowrap px-1 py-2 text-right text-xs font-semibold tabular-nums ${
                          transaction.type === 'INCOME' ? 'text-emerald-700' : 'text-slate-900'
                        }`}>
                          {transaction.type === 'INCOME' ? '+' : '−'}{formatINR(transaction.amountPaise)}
                        </td>
                        <td className="px-1 py-2">
                          <div className="flex items-center justify-center gap-0.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => onEdit(transaction)}
                                className="flex size-8 items-center justify-center rounded-md text-blue-700 hover:bg-blue-50"
                                aria-label={`Edit ${category?.name ?? 'expense'} expense`}
                              >
                                <Pencil aria-hidden="true" size={14} />
                              </button>
                            )}
                            {isOwnTransaction && (
                              <button
                                type="button"
                                disabled={deletingId === transaction.id}
                                onClick={() => onDelete(transaction)}
                                className="flex size-8 items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                aria-label={`Delete ${category?.name ?? 'transaction'} entry`}
                              >
                                <Trash2 aria-hidden="true" size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={pageIndex === 0}
              onClick={() => changePage(pageIndex - 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              <ArrowLeft aria-hidden="true" size={16} /> Previous
            </button>
            <p aria-live="polite" className="text-center text-xs tabular-nums text-slate-500">
              {firstItem}–{lastItem} of {transactions.length} · Page {pageIndex + 1} of {pageCount}
            </p>
            <button
              type="button"
              disabled={pageIndex >= pageCount - 1}
              onClick={() => changePage(pageIndex + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              Next <ArrowRight aria-hidden="true" size={16} />
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Swipe left or right to change pages · 10 entries per page
          </p>
        </>
      )}
    </section>
  )
}

function formatDate(dateString: string): string {
  const date = new Date(`${dateString}T00:00:00`)
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}
