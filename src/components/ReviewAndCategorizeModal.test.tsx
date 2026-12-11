import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { updateTransactionCategoryAndNote } from '../lib/transactionService'
import type { Category, Transaction } from '../types/finance'
import { ReviewAndCategorizeModal } from './ReviewAndCategorizeModal'

vi.mock('../lib/transactionService', () => ({
  updateTransactionCategoryAndNote: vi.fn(),
}))

const categories: Category[] = [
  {
    id: 'needs-review',
    name: 'Needs Review',
    type: 'expense',
    color: 'amber',
    icon: 'MoreHorizontal',
    sortOrder: 0,
  },
  {
    id: 'shopping',
    name: 'Shopping',
    type: 'expense',
    color: 'pink',
    icon: 'ShoppingBag',
    sortOrder: 1,
  },
]

const transaction: Transaction = {
  id: 'transaction-1',
  amountPaise: 92400,
  txnDate: '2026-12-11',
  monthKey: '2026-12',
  categoryId: 'needs-review',
  type: 'EXPENSE',
  paymentMode: 'UPI',
  loggedByEmail: 'person@example.com',
  loggedByName: 'Person',
  note: 'Market purchase',
}

describe('ReviewAndCategorizeModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(updateTransactionCategoryAndNote).mockResolvedValue()
  })

  it('tap-assigns a transaction and supports Undo', async () => {
    render(
      <ReviewAndCategorizeModal
        open
        transactions={[transaction]}
        categories={categories}
        activeWorkspaceId="workspace-1"
        onClose={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', {
      name: 'Select transaction ₹924.00 Market purchase',
    }))
    fireEvent.click(screen.getByRole('button', {
      name: 'Move selected transaction to Shopping',
    }))

    await waitFor(() => {
      expect(updateTransactionCategoryAndNote).toHaveBeenCalledWith(
        'workspace-1',
        'transaction-1',
        'shopping',
        'Market purchase',
      )
    })
    expect(screen.getByText('All caught up!')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => {
      expect(updateTransactionCategoryAndNote).toHaveBeenCalledWith(
        'workspace-1',
        'transaction-1',
        'needs-review',
        'Market purchase',
      )
    })
  })
})
