import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatINR, rupeesToPaise } from '../lib/format'
import type {
  Category,
  PaymentMode,
  RecurringTemplate,
  TransactionType,
} from '../types/finance'
import { useAuth } from '../context/useAuth'

const paymentModes: PaymentMode[] = ['UPI', 'CARD', 'CASH']

interface RecurringBillsManagerProps {
  categories: Category[]
  onBack: () => void
}

export function RecurringBillsManager({ categories, onBack }: RecurringBillsManagerProps) {
  const { activeWorkspaceId } = useAuth()
  const [templates, setTemplates] = useState<RecurringTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [type, setType] = useState<TransactionType>('expense')
  const [categoryId, setCategoryId] = useState('')
  const [dayOfMonth, setDayOfMonth] = useState('1')
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const availableCategories = useMemo(
    () => categories.filter(
      (category) => category.type === type && category.isActive !== false,
    ),
    [categories, type],
  )
  const selectedCategory = availableCategories.find((category) => category.id === categoryId)
    ?? availableCategories[0]

  useEffect(() => {
    if (!activeWorkspaceId) return
    return onSnapshot(
    collection(db, 'workspaces', activeWorkspaceId, 'recurring_templates'),
    (snapshot) => {
      const values = snapshot.docs.map((templateDoc) => ({
        ...templateDoc.data(),
        id: templateDoc.id,
      })) as RecurringTemplate[]
      values.sort((left, right) => left.dayOfMonth - right.dayOfMonth)
      setTemplates(values)
      setLoading(false)
    },
    (snapshotError) => {
      setError(snapshotError.message)
      setLoading(false)
    },
    )
  }, [activeWorkspaceId])

  async function addTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!selectedCategory) {
      setError('Add a category before creating a recurring bill.')
      return
    }
    const parsedDay = Number(dayOfMonth)
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 28) {
      setError('Choose a day from 1 to 28.')
      return
    }

    let amountPaise: number
    try {
      amountPaise = rupeesToPaise(amount)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid amount.')
      return
    }

    setSaving(true)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await addDoc(collection(db, 'workspaces', activeWorkspaceId, 'recurring_templates'), {
        name: name.trim(),
        amountPaise,
        categoryId: selectedCategory.id,
        type,
        paymentMode,
        dayOfMonth: parsedDay,
        lastPostedMonth: '',
        note: note.trim(),
        isActive: true,
      })
      setName('')
      setAmount('')
      setNote('')
      setFormOpen(false)
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save this template.')
    } finally {
      setSaving(false)
    }
  }

  async function toggleTemplate(template: RecurringTemplate) {
    setError(null)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'recurring_templates', template.id), {
        isActive: !template.isActive,
      })
    } catch (updateError: unknown) {
      setError(updateError instanceof Error ? updateError.message : 'Could not update this template.')
    }
  }

  async function removeTemplate(template: RecurringTemplate) {
    if (!window.confirm(`Delete the recurring template "${template.name}"?`)) return
    setError(null)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'recurring_templates', template.id))
    } catch (deleteError: unknown) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this template.')
    }
  }

  return (
    <section>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-600"
      >
        <ArrowLeft aria-hidden="true" size={17} /> Budget
      </button>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Recurring bills</h2>
          <p className="mt-1 text-sm text-slate-500">Auto-posts once per month from the due day.</p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((open) => !open)}
          className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white"
        >
          <Plus aria-hidden="true" size={16} /> Add
        </button>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {formOpen && (
        <form onSubmit={(event) => void addTemplate(event)} className="mb-5 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">New recurring template</h3>
          <label className="block text-xs font-medium text-slate-500">
            Name
            <input required maxLength={70} value={name} onChange={(event) => setName(event.target.value)} placeholder="Rent, broadband, SIP…" className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
          </label>
          <div className="grid grid-cols-1 gap-3">
            <label className="text-xs font-medium text-slate-500">
              Amount (₹)
              <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Day of month (1–28)
              <input required type="number" min="1" max="28" value={dayOfMonth} onChange={(event) => setDayOfMonth(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-500">
              Type
              <select value={type} onChange={(event) => setType(event.target.value as TransactionType)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900">
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-500">
              Category
              <select required value={selectedCategory?.id ?? ''} onChange={(event) => setCategoryId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900">
                {availableCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <PillSelect label="Payment mode" value={paymentMode} options={paymentModes} onChange={setPaymentMode} />
          </div>
          <label className="block text-xs font-medium text-slate-500">
            Note (optional)
            <input maxLength={120} value={note} onChange={(event) => setNote(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
          </label>
          <button type="submit" disabled={saving || !availableCategories.length} className="min-h-11 w-full rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300">
            {saving ? 'Saving…' : 'Save recurring template'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading recurring templates…</p>
      ) : templates.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
          No recurring templates yet.
        </p>
      ) : (
        <div className="space-y-3">
          {templates.map((template) => {
            const categoryName = categories.find((category) => category.id === template.categoryId)?.name
              ?? 'Unknown category'
            return (
              <article key={template.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{template.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {categoryName} · Day {template.dayOfMonth} · {template.paymentMode}
                  </p>
                  <p className="mt-1 text-sm font-medium tabular-nums text-slate-700">{formatINR(template.amountPaise)}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={template.isActive}
                  aria-label={`${template.isActive ? 'Disable' : 'Enable'} ${template.name}`}
                  onClick={() => void toggleTemplate(template)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition ${template.isActive ? 'bg-emerald-600' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-1 size-5 rounded-full bg-white transition ${template.isActive ? 'left-6' : 'left-1'}`} />
                </button>
                <button type="button" onClick={() => void removeTemplate(template)} aria-label={`Delete ${template.name}`} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50">
                  <Trash2 aria-hidden="true" size={17} />
                </button>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

interface PillSelectProps<Value extends string> {
  label: string
  value: Value
  options: readonly Value[]
  onChange: (value: Value) => void
}

function PillSelect<Value extends string>({ label, value, options, onChange }: PillSelectProps<Value>) {
  return (
    <label className="text-xs font-medium text-slate-500">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as Value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900">
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  )
}
