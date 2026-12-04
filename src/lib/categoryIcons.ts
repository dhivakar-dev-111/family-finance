const categoryIconKeywords: Array<[string, string[]]> = [
  ['Utensils', ['dining', 'restaurant', 'cafe']],
  ['ShoppingBasket', ['grocery', 'groceries', 'supermarket']],
  ['Car', ['fuel', 'commute', 'transport', 'travel', 'taxi', 'vehicle', 'car']],
  ['Home', ['rent', 'home', 'housing']],
  ['Heart', ['health', 'fitness', 'medical', 'doctor', 'pharmacy']],
  ['ShoppingBag', ['shopping', 'clothes', 'clothing', 'retail']],
  ['Briefcase', ['salary', 'job', 'work']],
  ['CircleDollarSign', ['income', 'earning', 'earnings', 'interest', 'dividend']],
  ['Landmark', ['bank', 'fd', 'rd', 'deposit', 'deposits']],
  ['CreditCard', ['emi', 'loan', 'credit', 'card']],
  ['IndianRupee', ['bill', 'bills', 'utility', 'utilities', 'electricity', 'water', 'internet']],
  ['MoreHorizontal', ['misc', 'miscellaneous', 'other']],
]

export function getCategoryIconName(categoryName: string): string {
  const words = new Set(categoryName.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  return categoryIconKeywords.find(([, keywords]) =>
    keywords.some((keyword) => words.has(keyword)),
  )?.[0] ?? 'Tag'
}
