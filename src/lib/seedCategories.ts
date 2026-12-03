import { collection, doc, getDocs, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import type { Category } from '../types/finance'

type SeedCategory = Omit<Category, 'id'>

const defaultCategories: SeedCategory[] = [
  { name: 'Groceries', type: 'expense', color: 'emerald', icon: 'ShoppingBasket', sortOrder: 0, monthlyLimitPaise: 2_500_000 },
  { name: 'Dining Out', type: 'expense', color: 'orange', icon: 'Utensils', sortOrder: 1, monthlyLimitPaise: 500_000 },
  { name: 'Fuel & Commute', type: 'expense', color: 'blue', icon: 'Car', sortOrder: 2, monthlyLimitPaise: 800_000 },
  { name: 'Bills & Utilities', type: 'expense', color: 'amber', icon: 'IndianRupee', sortOrder: 3, monthlyLimitPaise: 800_000 },
  { name: 'Rent / EMI', type: 'expense', color: 'violet', icon: 'Home', sortOrder: 4, monthlyLimitPaise: 2_500_000 },
  { name: 'Health & Fitness', type: 'expense', color: 'rose', icon: 'Heart', sortOrder: 5, monthlyLimitPaise: 500_000 },
  { name: 'Shopping', type: 'expense', color: 'pink', icon: 'ShoppingBag', sortOrder: 6, monthlyLimitPaise: 500_000 },
  { name: 'Misc.', type: 'expense', color: 'slate', icon: 'MoreHorizontal', sortOrder: 7, monthlyLimitPaise: 300_000 },
  { name: 'Salary', type: 'income', color: 'green', icon: 'Briefcase', sortOrder: 8 },
  { name: 'Other Income', type: 'income', color: 'teal', icon: 'CircleDollarSign', sortOrder: 9 },
]

export async function seedCategories(): Promise<void> {
  const categoriesRef = collection(db, 'categories')
  const existingCategories = await getDocs(categoriesRef)
  if (!existingCategories.empty) {
    return
  }

  const batch = writeBatch(db)
  for (const category of defaultCategories) {
    const categoryId = getCategoryId(category.name)
    batch.set(doc(categoriesRef, categoryId), category)
  }
  await batch.commit()
}

function getCategoryId(name: string): string {
  const ids: Record<string, string> = {
    'Fuel & Commute': 'fuel',
    'Bills & Utilities': 'bills',
    'Rent / EMI': 'rent-emi',
    'Health & Fitness': 'health',
    'Dining Out': 'dining-out',
    'Other Income': 'other-income',
    'Misc.': 'misc',
  }
  return ids[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
