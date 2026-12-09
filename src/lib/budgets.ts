import { doc, runTransaction } from 'firebase/firestore'
import { db } from './firebase'
import type { Category } from '../types/finance'

export function getCategoryBudgetDocumentId(loggedByEmail: string, categoryId: string): string {
  return `${encodeURIComponent(loggedByEmail.trim().toLowerCase())}_${categoryId}`
}

export async function copyLegacyCategoryBudgets(
  categories: Category[],
  loggedByEmail: string,
  activeWorkspaceId: string,
): Promise<void> {
  const categoriesWithBudgets = categories.filter((category) =>
    category.type === 'expense'
    && Number.isSafeInteger(category.monthlyLimitPaise)
    && (category.monthlyLimitPaise ?? 0) > 0,
  )

  for (const category of categoriesWithBudgets) {
    const monthlyLimitPaise = category.monthlyLimitPaise
    if (!monthlyLimitPaise) continue

    const budgetRef = doc(
      db,
      'workspaces',
      activeWorkspaceId,
      'category_budgets',
      getCategoryBudgetDocumentId(loggedByEmail, category.id),
    )
    await runTransaction(db, async (transaction) => {
      const currentBudget = await transaction.get(budgetRef)
      if (currentBudget.exists()) return
      transaction.set(budgetRef, {
        categoryId: category.id,
        loggedByEmail,
        monthlyLimitPaise,
      })
    })
  }
}
