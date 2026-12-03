const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatINR(paise: number): string {
  return inrFormatter.format(paise / 100)
}

export function rupeesToPaise(input: string): number {
  const value = input.trim()
  const match = /^(\d+)(?:\.(\d{0,2}))?$/.exec(value)
  if (!match) {
    throw new TypeError('Enter a positive amount with no more than two decimal places.')
  }

  const rupees = Number(match[1])
  const paise = Number((match[2] ?? '').padEnd(2, '0'))
  const amountPaise = rupees * 100 + paise
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new RangeError('Amount must be a positive, safe integer number of paise.')
  }

  return amountPaise
}

export function getTodayDateStr(): string {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7)
}
