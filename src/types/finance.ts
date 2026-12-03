import type { Timestamp } from 'firebase/firestore'

export type TransactionType = 'income' | 'expense'
export type StoredTransactionType = 'INCOME' | 'EXPENSE'
export type PaymentMode = 'UPI' | 'CARD' | 'CASH'
export type TransactionScope = 'SHARED' | 'PERSONAL'

export interface Category {
  id: string
  name: string
  type: TransactionType
  color: string
  icon: string
  sortOrder: number
  monthlyLimitPaise?: number
}

export interface Transaction {
  id: string
  amountPaise: number
  txnDate: string
  monthKey: string
  categoryId: string
  type: StoredTransactionType
  paymentMode: PaymentMode
  scope: TransactionScope
  loggedByEmail: string
  loggedByName: string
  note?: string
  createdAt?: Timestamp | null
}

export interface RecurringTemplate {
  id: string
  name: string
  amountPaise: number
  categoryId: string
  type: TransactionType
  paymentMode: PaymentMode
  scope: TransactionScope
  dayOfMonth: number
  lastPostedMonth?: string
  note?: string
  isActive: boolean
}

export interface Goal {
  id: string
  name: string
  targetAmountPaise: number
  currentPaise: number
  targetDate: string
}
