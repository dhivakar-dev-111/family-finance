import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Category } from '../types/finance'
import { QuickAddTab } from './QuickAddTab'

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({
    user: {
      email: 'person@example.com',
      displayName: 'Person',
    },
    activeWorkspaceId: 'workspace-1',
    memberCount: 1,
  }),
}))

vi.mock('../lib/firebase', () => ({
  db: {},
}))

const categories: Category[] = [
  {
    id: 'food',
    name: 'Food',
    type: 'expense',
    color: 'blue',
    icon: 'Utensils',
    sortOrder: 0,
  },
]

function renderQuickAdd(monthKey: string) {
  return render(
    <QuickAddTab
      categories={categories}
      transactions={[]}
      monthKey={monthKey}
      loading={false}
      dataError={null}
      seedError={null}
      filterMode="self"
      onFilterModeChange={vi.fn()}
      allowedEmails={[]}
      personEmail="person@example.com"
      onPersonChange={vi.fn()}
    />,
  )
}

describe('QuickAddTab date and note layout', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 11, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the Note input directly and keeps the date beside the heading', () => {
    renderQuickAdd('2026-12')

    expect(screen.getByPlaceholderText('Optional note')).toBeVisible()
    expect(screen.queryByText('Add note or change date')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Transaction date')).toHaveValue('2026-12-11')
  })

  it('updates the date to the first day when the selected month changes', () => {
    const { rerender } = renderQuickAdd('2026-12')

    rerender(
      <QuickAddTab
        categories={categories}
        transactions={[]}
        monthKey="2027-01"
        loading={false}
        dataError={null}
        seedError={null}
        filterMode="self"
        onFilterModeChange={vi.fn()}
        allowedEmails={[]}
        personEmail="person@example.com"
        onPersonChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Transaction date')).toHaveValue('2027-01-01')
  })
})
