import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import type { Category, Transaction } from '../types/finance'

interface MonthData {
  categories: Category[]
  transactions: Transaction[]
  loading: boolean
  error: string | null
}

interface MonthDataState {
  selectedMonth: string
  loggedByEmail: string | null
  categories: Category[]
  transactions: Transaction[]
  categoriesReady: boolean
  transactionsReady: boolean
  error: string | null
}

function emptyMonthData(selectedMonth: string, loggedByEmail: string | null): MonthDataState {
  return {
    selectedMonth,
    loggedByEmail,
    categories: [],
    transactions: [],
    categoriesReady: false,
    transactionsReady: false,
    error: null,
  }
}

function timestampValue(timestamp: Timestamp | null | undefined): number {
  return timestamp?.toMillis() ?? 0
}

export function useMonthData(
  selectedMonth: string,
  enabled: boolean,
  loggedByEmail: string | null,
  activeWorkspaceId: string | null,
  refreshNonce: number,
): MonthData {
  const [data, setData] = useState<MonthDataState>(() => emptyMonthData('', null))

  useEffect(() => {
    if (!enabled || !activeWorkspaceId) return
    let active = true
    const updateData = (update: (current: MonthDataState) => MonthDataState) => {
      if (!active) return
      setData((current) =>
        update(
          current.selectedMonth === selectedMonth && current.loggedByEmail === loggedByEmail
            ? current
            : emptyMonthData(selectedMonth, loggedByEmail),
        ),
      )
    }

    const unsubscribeCategories = onSnapshot(
      query(collection(db, 'workspaces', activeWorkspaceId, 'categories'), orderBy('sortOrder')),
      (snapshot) => {
        const nextCategories = snapshot.docs.map((categoryDoc) => ({
            ...categoryDoc.data(),
            id: categoryDoc.id,
          })) as Category[]
        updateData((current) => ({
          ...current,
          categories: nextCategories,
          categoriesReady: true,
        }))
      },
      (snapshotError) => {
        updateData((current) => ({
          ...current,
          categoriesReady: true,
          error: snapshotError.message,
        }))
      },
    )
    const transactionsQuery = loggedByEmail
      ? query(
        collection(db, 'workspaces', activeWorkspaceId, 'transactions'),
        where('monthKey', '==', selectedMonth),
        where('loggedByEmail', '==', loggedByEmail),
      )
      : query(collection(db, 'workspaces', activeWorkspaceId, 'transactions'), where('monthKey', '==', selectedMonth))
    const unsubscribeTransactions = onSnapshot(
      transactionsQuery,
      (snapshot) => {
        const monthTransactions = snapshot.docs.map((transactionDoc) => ({
          ...transactionDoc.data(),
          id: transactionDoc.id,
        })) as Transaction[]

        monthTransactions.sort((left, right) => {
          const dateOrder = right.txnDate.localeCompare(left.txnDate)
          return dateOrder || timestampValue(right.createdAt) - timestampValue(left.createdAt)
        })
        updateData((current) => ({
          ...current,
          transactions: monthTransactions,
          transactionsReady: true,
        }))
      },
      (snapshotError) => {
        updateData((current) => ({
          ...current,
          transactionsReady: true,
          error: snapshotError.message,
        }))
      },
    )

    return () => {
      active = false
      unsubscribeCategories()
      unsubscribeTransactions()
    }
  }, [selectedMonth, enabled, loggedByEmail, activeWorkspaceId, refreshNonce])

  if (!enabled) {
    return { categories: [], transactions: [], loading: false, error: null }
  }
  if (data.selectedMonth !== selectedMonth || data.loggedByEmail !== loggedByEmail) {
    return { categories: [], transactions: [], loading: true, error: null }
  }

  return {
    categories: data.categories,
    transactions: data.transactions,
    loading: !data.categoriesReady || !data.transactionsReady,
    error: data.error,
  }
}
