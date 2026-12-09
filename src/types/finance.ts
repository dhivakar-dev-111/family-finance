import type { Timestamp } from 'firebase/firestore'

export type TransactionType = 'income' | 'expense'
export type StoredTransactionType = 'INCOME' | 'EXPENSE'
export type PaymentMode = 'UPI' | 'CARD' | 'CASH'
export type EntryFilterMode = 'self' | 'all' | 'person'

export interface Category {
  id: string
  name: string
  type: TransactionType
  color: string
  icon: string
  sortOrder: number
  monthlyLimitPaise?: number
  isActive?: boolean
  active?: boolean
}

export interface CategoryBudget {
  id: string
  categoryId: string
  loggedByEmail: string
  monthlyLimitPaise: number
}

export interface Transaction {
  id: string
  amountPaise: number
  txnDate: string
  monthKey: string
  categoryId: string
  type: StoredTransactionType
  paymentMode: PaymentMode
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
