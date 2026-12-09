import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'
import { getMonthKey, getTodayDateStr } from './format'
import type { RecurringTemplate, StoredTransactionType } from '../types/finance'

export async function postDueRecurringTransactions(user: User, activeWorkspaceId: string): Promise<number> {
  if (!user.email) {
    throw new Error('Your account email is unavailable; recurring transactions were not posted.')
  }

  const today = getTodayDateStr()
  const currentMonthKey = getMonthKey(today)
  const currentDay = Number(today.slice(-2))
  const templatesSnapshot = await getDocs(
    query(
      collection(db, 'workspaces', activeWorkspaceId, 'recurring_templates'),
      where('isActive', '==', true),
    ),
  )

  let postedCount = 0
  for (const templateSnapshot of templatesSnapshot.docs) {
    const template = {
      ...templateSnapshot.data(),
      id: templateSnapshot.id,
    } as RecurringTemplate
    if (template.dayOfMonth > currentDay || template.lastPostedMonth === currentMonthKey) {
      continue
    }
    if (
      !Number.isSafeInteger(template.amountPaise)
      || template.amountPaise <= 0
      || !Number.isInteger(template.dayOfMonth)
      || template.dayOfMonth < 1
      || template.dayOfMonth > 28
      || !template.categoryId
      || (template.type !== 'expense' && template.type !== 'income')
      || !['UPI', 'CARD', 'CASH'].includes(template.paymentMode)
    ) {
      throw new Error(`Recurring template "${template.name || template.id}" has invalid details.`)
    }

    const transactionType: StoredTransactionType =
      template.type === 'income' ? 'INCOME' : 'EXPENSE'
    const txnDate = `${currentMonthKey}-${String(template.dayOfMonth).padStart(2, '0')}`
    const transactionId = `rec_${template.id}_${currentMonthKey}`
    await setDoc(doc(db, 'workspaces', activeWorkspaceId, 'transactions', transactionId), {
      amountPaise: template.amountPaise,
      txnDate,
      monthKey: currentMonthKey,
      categoryId: template.categoryId,
      type: transactionType,
      paymentMode: template.paymentMode,
      note: template.note ?? template.name,
      loggedByEmail: user.email,
      loggedByName: user.displayName?.trim() || user.email,
      createdAt: serverTimestamp(),
    })
    await updateDoc(templateSnapshot.ref, { lastPostedMonth: currentMonthKey })
    postedCount += 1
  }

  return postedCount
}
