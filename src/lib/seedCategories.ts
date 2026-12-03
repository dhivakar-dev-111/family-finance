import { collection, doc, getDocs, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import type { Category } from '../types/finance'

type SeedCategory = Omit<Category, 'id'>

const defaultCategories: SeedCategory[] = [
  { name: 'Groceries', type: 'expense', color: 'emerald', icon: 'ShoppingBasket', sortOrder: 0, monthlyLimitPaise: 2_500_000 },
  { name: 'Dining Out', type: 'expense', color: 'orange', icon: 'Utensils', sortOrder: 1, monthlyLimitPaise: 500_000 },
  { name: 'Fuel & Commute', type: 'expense', color: 'blue', icon: 'Car', sortOrder: 2, monthlyLimitPaise: 800_000 },
  { name: 'Bills & Utilities', type: 'expense', color: 'amber', icon: 'IndianRupee', sortOrder: 3, monthlyLimitPaise: 800_000 },
  { name: 'Rent', type: 'expense', color: 'violet', icon: 'Home', sortOrder: 4, monthlyLimitPaise: 1_500_000 },
  { name: 'EMI', type: 'expense', color: 'purple', icon: 'CreditCard', sortOrder: 4.5, monthlyLimitPaise: 1_000_000 },
  { name: 'Health & Fitness', type: 'expense', color: 'rose', icon: 'Heart', sortOrder: 5, monthlyLimitPaise: 500_000 },
  { name: 'Shopping', type: 'expense', color: 'pink', icon: 'ShoppingBag', sortOrder: 6, monthlyLimitPaise: 500_000 },
  { name: 'Misc.', type: 'expense', color: 'slate', icon: 'MoreHorizontal', sortOrder: 7, monthlyLimitPaise: 300_000 },
  { name: 'Salary', type: 'income', color: 'green', icon: 'Briefcase', sortOrder: 8 },
  { name: 'Other Income', type: 'income', color: 'teal', icon: 'CircleDollarSign', sortOrder: 9 },
]

export async function seedCategories(): Promise<void> {
  const categoriesRef = collection(db, 'categories')
  const existingCategories = await getDocs(categoriesRef)
  const batch = writeBatch(db)
  let hasChanges = false

  if (existingCategories.empty) {
    for (const category of defaultCategories) {
      batch.set(doc(categoriesRef, getCategoryId(category.name)), category)
    }
    hasChanges = true
  } else {
    const existingNames = new Set(
      existingCategories.docs
        .map((categoryDoc) => String(categoryDoc.data().name ?? '').trim().toLowerCase())
        .filter(Boolean),
    )
    for (const category of defaultCategories.filter(
      (item) => item.name === 'Rent' || item.name === 'EMI',
    )) {
      if (!existingNames.has(category.name.toLowerCase())) {
        batch.set(doc(categoriesRef, getCategoryId(category.name)), category)
        hasChanges = true
      }
    }

    const combinedCategory = existingCategories.docs.find(
      (categoryDoc) =>
        categoryDoc.id === 'rent-emi'
        || String(categoryDoc.data().name ?? '').trim().toLowerCase() === 'rent / emi',
    )
    if (combinedCategory && combinedCategory.data().isActive !== false) {
      batch.update(combinedCategory.ref, { isActive: false })
      hasChanges = true
    }
  }

  if (hasChanges) {
    await batch.commit()
  }
}

function getCategoryId(name: string): string {
  const ids: Record<string, string> = {
    'Fuel & Commute': 'fuel',
    'Bills & Utilities': 'bills',
    'Health & Fitness': 'health',
    'Dining Out': 'dining-out',
    'Other Income': 'other-income',
    'Misc.': 'misc',
  }
  return ids[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
