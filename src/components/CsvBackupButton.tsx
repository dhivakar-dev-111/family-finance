import { useState } from 'react'
import { collection, getDocs, query, where } from 'firebase/firestore'
import { Download } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatINR } from '../lib/format'
import type { Category, Transaction } from '../types/finance'
import { useAuth } from '../context/useAuth'

interface CsvBackupButtonProps {
  monthKey: string
  transactions: Transaction[]
  categories: Category[]
  loggedByEmail: string | null
}

export function CsvBackupButton({
  monthKey,
  transactions,
  categories,
  loggedByEmail,
}: CsvBackupButtonProps) {
  const { activeWorkspaceId } = useAuth()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function exportTransactions(rows: Transaction[], fileName: string) {
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]))
    const columns = [
      'Date',
      'Month',
      'Type',
      'Category',
      'Amount Paise',
      'Amount INR',
      'Payment Mode',
      'Note',
      'Logged By',
      'Logged By Email',
    ]
    const csvRows = rows.map((transaction) => [
      transaction.txnDate,
      transaction.monthKey,
      transaction.type,
      categoryNames.get(transaction.categoryId) ?? 'Unknown category',
      String(transaction.amountPaise),
      formatINR(transaction.amountPaise),
      transaction.paymentMode,
      transaction.note ?? '',
      transaction.loggedByName,
      transaction.loggedByEmail,
    ])
    const csv = [columns, ...csvRows]
      .map((row) => row.map(escapeCsvValue).join(','))
      .join('\r\n')
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setOpen(false)
    setError(null)
  }

  async function exportFullYear() {
    setBusy(true)
    setError(null)
    try {
      const year = monthKey.slice(0, 4)
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      const transactionsCollection = collection(db, 'workspaces', activeWorkspaceId, 'transactions')
      const snapshot = await getDocs(loggedByEmail
        ? query(
          transactionsCollection,
          where('loggedByEmail', '==', loggedByEmail),
          where('monthKey', '>=', `${year}-01`),
          where('monthKey', '<=', `${year}-12`),
        )
        : query(
          transactionsCollection,
          where('monthKey', '>=', `${year}-01`),
          where('monthKey', '<=', `${year}-12`),
        ))
      const rows = snapshot.docs.map((transactionDoc) => ({
        ...transactionDoc.data(),
        id: transactionDoc.id,
      })) as Transaction[]
      rows.sort((left, right) =>
        right.txnDate.localeCompare(left.txnDate)
        || right.id.localeCompare(left.id),
      )
      exportTransactions(rows, `family-finance-${year}-backup.csv`)
    } catch (exportError: unknown) {
      setError(exportError instanceof Error ? exportError.message : 'Could not export the full-year backup.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Backup or export CSV"
        aria-expanded={open}
        onClick={() => {
          setError(null)
          setOpen((current) => !current)
        }}
        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      >
        <Download aria-hidden="true" size={18} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <button
            type="button"
            onClick={() => exportTransactions(transactions, `family-finance-${monthKey}-backup.csv`)}
            className="min-h-10 w-full rounded-lg px-3 text-left text-sm text-slate-700 hover:bg-slate-50"
          >
            Export {monthKey}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void exportFullYear()}
            className="min-h-10 w-full rounded-lg px-3 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {busy ? 'Preparing backup…' : `Export full year ${monthKey.slice(0, 4)}`}
          </button>
          {error && <p role="alert" className="px-3 py-2 text-xs text-rose-700">{error}</p>}
        </div>
      )}
    </div>
  )
}

function escapeCsvValue(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}
