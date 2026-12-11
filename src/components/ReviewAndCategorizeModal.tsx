import { useMemo, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  Briefcase,
  Car,
  CircleDollarSign,
  CreditCard,
  Heart,
  Home,
  IndianRupee,
  Landmark,
  MoreHorizontal,
  Pencil,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react'
import { formatINR } from '../lib/format'
import { updateTransactionCategoryAndNote } from '../lib/transactionService'
import type { Category, Transaction } from '../types/finance'

const categoryIcons: Record<string, LucideIcon> = {
  ShoppingBasket,
  Utensils,
  Car,
  Home,
  Heart,
  ShoppingBag,
  MoreHorizontal,
  Briefcase,
  CircleDollarSign,
  CreditCard,
  IndianRupee,
  Landmark,
  Receipt: IndianRupee,
}

interface ReviewAndCategorizeModalProps {
  open: boolean
  transactions: Transaction[]
  categories: Category[]
  activeWorkspaceId: string | null
  onClose: () => void
}

interface UndoState {
  transaction: Transaction
  previousCategoryId: string
  previousNote: string
  categoryName: string
  note: string
}

function isNeedsReviewCategory(category: Category): boolean {
  return category.name.trim().toLowerCase() === 'needs review'
    || category.id.trim().toLowerCase().replace(/_/g, '-') === 'needs-review'
}

function isNeedsReviewTransaction(
  transaction: Transaction,
  categories: Category[],
): boolean {
  const category = categories.find((item) => item.id === transaction.categoryId)
  return (category ? isNeedsReviewCategory(category) : false)
    || transaction.categoryId.trim().toLowerCase().replace(/_/g, '-') === 'needs-review'
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${date}T00:00:00`))
}

function TransactionCard({
  transaction,
  selected,
  note,
  editing,
  onSelect,
  onEdit,
  onNoteChange,
}: {
  transaction: Transaction
  selected: boolean
  note: string
  editing: boolean
  onSelect: () => void
  onEdit: () => void
  onNoteChange: (value: string) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useDraggable({ id: transaction.id, data: { transaction } })
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined

  return (
    <article
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Select transaction ${formatINR(transaction.amountPaise)} ${note || 'no note'}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
      className={`cursor-grab rounded-2xl border bg-white p-3 shadow-sm transition ${
        selected
          ? 'border-blue-600 ring-2 ring-blue-100'
          : 'border-slate-200 hover:border-blue-300'
      } ${isDragging ? 'opacity-50' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-lg font-bold tabular-nums text-slate-900">
          {formatINR(transaction.amountPaise)}
        </p>
        <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
          {transaction.paymentMode}
        </span>
      </div>
      <div className="mt-2 flex items-start gap-2">
        {editing ? (
          <input
            autoFocus
            value={note}
            maxLength={120}
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(event) => onNoteChange(event.target.value)}
            onBlur={() => onEdit()}
            className="min-h-9 min-w-0 flex-1 rounded-lg border border-blue-300 px-2 text-sm text-slate-900"
          />
        ) : (
          <p className="min-w-0 flex-1 text-sm font-medium text-slate-800">
            {note || 'No note'}
          </p>
        )}
        <button
          type="button"
          aria-label={editing ? 'Finish editing note' : 'Edit transaction note'}
          onClick={(event) => {
            event.stopPropagation()
            onEdit()
          }}
          onPointerDown={(event) => event.stopPropagation()}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
        >
          <Pencil aria-hidden="true" size={15} />
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">{formatDate(transaction.txnDate)}</p>
    </article>
  )
}

function CategoryDropZone({
  category,
  selected,
  onAssign,
}: {
  category: Category
  selected: boolean
  onAssign: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: category.id })
  const Icon = categoryIcons[category.icon] ?? Tag

  return (
    <button
      ref={setNodeRef}
      type="button"
      disabled={!selected}
      onClick={onAssign}
      aria-label={`Move selected transaction to ${category.name}`}
      className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border px-2 text-center transition ${
        isOver
          ? 'scale-[1.03] border-blue-600 bg-blue-50 text-blue-800'
          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300'
      } disabled:cursor-default disabled:opacity-60`}
    >
      <Icon aria-hidden="true" size={22} />
      <span className="text-xs font-semibold">{category.name}</span>
    </button>
  )
}

export function ReviewAndCategorizeModal({
  open,
  transactions,
  categories,
  activeWorkspaceId,
  onClose,
}: ReviewAndCategorizeModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editedNotes, setEditedNotes] = useState<Record<string, string>>({})
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set())
  const [undo, setUndo] = useState<UndoState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )

  const queue = useMemo(
    () => transactions.filter(
      (transaction) =>
        isNeedsReviewTransaction(transaction, categories)
        && !removedIds.has(transaction.id),
    ),
    [categories, removedIds, transactions],
  )
  const dropZones = useMemo(
    () => categories.filter(
      (category) =>
        category.type === 'expense'
        && category.isActive !== false
        && !isNeedsReviewCategory(category),
    ),
    [categories],
  )

  function close() {
    setSelectedId(null)
    setEditingNoteId(null)
    setEditedNotes({})
    setRemovedIds(new Set())
    setUndo(null)
    setError(null)
    onClose()
  }

  async function assign(transactionId: string, categoryId: string) {
    if (!activeWorkspaceId) {
      setError('Workspace is still loading.')
      return
    }
    const transaction = queue.find((item) => item.id === transactionId)
    const category = dropZones.find((item) => item.id === categoryId)
    if (!transaction || !category) return
    const note = editedNotes[transaction.id] ?? transaction.note ?? ''
    const previousNote = transaction.note ?? ''
    setRemovedIds((current) => new Set(current).add(transaction.id))
    setSelectedId(null)
    setError(null)
    setUndo({
      transaction,
      previousCategoryId: transaction.categoryId,
      previousNote,
      categoryName: category.name,
      note,
    })
    try {
      await updateTransactionCategoryAndNote(
        activeWorkspaceId,
        transaction.id,
        category.id,
        note,
      )
    } catch (updateError: unknown) {
      setRemovedIds((current) => {
        const next = new Set(current)
        next.delete(transaction.id)
        return next
      })
      setUndo(null)
      setError(updateError instanceof Error ? updateError.message : 'Could not move this transaction.')
    }
  }

  async function undoMove() {
    if (!undo || !activeWorkspaceId) return
    const state = undo
    setUndo(null)
    setRemovedIds((current) => {
      const next = new Set(current)
      next.delete(state.transaction.id)
      return next
    })
    setEditedNotes((current) => ({
      ...current,
      [state.transaction.id]: state.previousNote,
    }))
    try {
      await updateTransactionCategoryAndNote(
        activeWorkspaceId,
        state.transaction.id,
        state.previousCategoryId,
        state.previousNote,
      )
    } catch (updateError: unknown) {
      setRemovedIds((current) => new Set(current).add(state.transaction.id))
      setError(updateError instanceof Error ? updateError.message : 'Could not undo this move.')
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    if (!event.over) return
    void assign(String(event.active.id), String(event.over.id))
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-categorize-title"
        className="flex h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl bg-slate-50 shadow-2xl sm:rounded-3xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
          <div>
            <h2 id="review-categorize-title" className="text-lg font-semibold text-slate-900">
              Review &amp; Categorize
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Drag a transaction or tap one, then tap a category.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close review and categorize"
            onClick={close}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <X aria-hidden="true" size={20} />
          </button>
        </header>

        {error && (
          <p role="alert" className="mx-4 mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}

        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div className="flex-1 overflow-y-auto p-4">
            {queue.length === 0 ? (
              <div className="flex min-h-72 items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-4 text-center">
                <div>
                  <p className="text-lg font-semibold text-slate-900">All caught up!</p>
                  <p className="mt-1 text-sm text-slate-500">No transactions left to review.</p>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Needs Review ({queue.length})
                  </h3>
                  <div className="space-y-2">
                    {queue.map((transaction) => (
                      <TransactionCard
                        key={transaction.id}
                        transaction={transaction}
                        selected={selectedId === transaction.id}
                        note={editedNotes[transaction.id] ?? transaction.note ?? ''}
                        editing={editingNoteId === transaction.id}
                        onSelect={() => setSelectedId(transaction.id)}
                        onEdit={() => setEditingNoteId(
                          editingNoteId === transaction.id ? null : transaction.id,
                        )}
                        onNoteChange={(value) => setEditedNotes((current) => ({
                          ...current,
                          [transaction.id]: value,
                        }))}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Categories
                  </h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {dropZones.map((category) => (
                      <CategoryDropZone
                        key={category.id}
                        category={category}
                        selected={selectedId !== null}
                        onAssign={() => selectedId && void assign(selectedId, category.id)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </DndContext>

        {undo && (
          <div className="shrink-0 border-t border-slate-200 bg-white p-3">
            <p role="status" className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-700">
              Moved {formatINR(undo.transaction.amountPaise)} to {undo.categoryName}
              <button
                type="button"
                onClick={() => void undoMove()}
                className="min-h-8 rounded-lg px-2 font-semibold text-blue-700 hover:bg-blue-50"
              >
                Undo
              </button>
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
