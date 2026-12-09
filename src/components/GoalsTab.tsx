import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { addDoc, collection, deleteDoc, doc, increment, onSnapshot, updateDoc } from 'firebase/firestore'
import { Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatINR, getTodayDateStr, rupeesToPaise } from '../lib/format'
import type { Goal } from '../types/finance'
import { useAuth } from '../context/useAuth'

export function GoalsTab({ selectedMonth }: { selectedMonth: string }) {
  const { activeWorkspaceId } = useAuth()
  const [goals, setGoals] = useState<Goal[]>([])
  const [loading, setLoading] = useState(true)
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [targetAmount, setTargetAmount] = useState('')
  const [targetDate, setTargetDate] = useState(`${selectedMonth.slice(0, 4)}-12-31`)
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!activeWorkspaceId) return
    return onSnapshot(
    collection(db, 'workspaces', activeWorkspaceId, 'goals'),
    (snapshot) => {
      const values = snapshot.docs.map((goalDoc) => ({
        ...goalDoc.data(),
        id: goalDoc.id,
      })) as Goal[]
      values.sort((left, right) => left.targetDate.localeCompare(right.targetDate))
      setGoals(values)
      setLoading(false)
    },
    (snapshotError) => {
      setError(snapshotError.message)
      setLoading(false)
    },
    )
  }, [activeWorkspaceId])
  const selectedYear = selectedMonth.slice(0, 4)

  const yearGoals = useMemo(
    () => goals.filter((goal) => goal.targetDate.startsWith(`${selectedYear}-`)),
    [goals, selectedYear],
  )

  function startEditingGoal(goal: Goal) {
    setEditingGoalId(goal.id)
    setName(goal.name)
    setTargetAmount((goal.targetAmountPaise / 100).toFixed(2))
    setTargetDate(goal.targetDate)
    setFormOpen(true)
    setError(null)
    setNotice(null)
  }

  function cancelEditingGoal() {
    setEditingGoalId(null)
    setName('')
    setTargetAmount('')
    setTargetDate(`${selectedYear}-12-31`)
    setFormOpen(false)
    setError(null)
  }

  async function saveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    if (!name.trim()) {
      setError('Enter a goal name.')
      return
    }
    if (!new RegExp(`^${selectedYear}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$`).test(targetDate)) {
      setError(`Choose a target date in ${selectedYear}.`)
      return
    }

    let targetAmountPaise: number
    try {
      targetAmountPaise = rupeesToPaise(targetAmount)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid target amount.')
      return
    }

    setSaving(true)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      if (editingGoalId) {
        await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'goals', editingGoalId), {
          name: name.trim(),
          targetAmountPaise,
          targetDate,
        })
      } else {
        await addDoc(collection(db, 'workspaces', activeWorkspaceId, 'goals'), {
          name: name.trim(),
          targetAmountPaise,
          currentPaise: 0,
          targetDate,
        })
      }
      setName('')
      setTargetAmount('')
      setTargetDate(`${selectedYear}-12-31`)
      setEditingGoalId(null)
      setFormOpen(false)
      setNotice(editingGoalId ? 'Savings goal updated' : 'Savings goal added')
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not add this goal.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteGoal(goal: Goal) {
    if (!window.confirm(`Delete the savings goal "${goal.name}"? This cannot be undone.`)) return
    setError(null)
    setNotice(null)
    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await deleteDoc(doc(db, 'workspaces', activeWorkspaceId, 'goals', goal.id))
      if (editingGoalId === goal.id) cancelEditingGoal()
      setNotice(`${goal.name} goal deleted`)
    } catch (deleteError: unknown) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this goal.')
    }
  }

  async function addContribution(goal: Goal) {
    const input = window.prompt(`Contribution to ${goal.name} (₹):`)
    if (input === null) return
    setError(null)
    setNotice(null)
    let contributionPaise: number
    try {
      contributionPaise = rupeesToPaise(input)
    } catch (validationError: unknown) {
      setError(validationError instanceof Error ? validationError.message : 'Enter a valid contribution.')
      return
    }

    try {
      if (!activeWorkspaceId) throw new Error('Workspace is still loading.')
      await updateDoc(doc(db, 'workspaces', activeWorkspaceId, 'goals', goal.id), {
        currentPaise: increment(contributionPaise),
      })
      setNotice(`Contribution added to ${goal.name}`)
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Could not add this contribution.')
    }
  }

  return (
    <section>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{selectedYear} savings plan</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Goals</h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null)
            if (formOpen) {
              cancelEditingGoal()
            } else {
              setEditingGoalId(null)
              setName('')
              setTargetAmount('')
              setTargetDate(`${selectedYear}-12-31`)
              setFormOpen(true)
            }
          }}
          className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white"
        >
          <Plus aria-hidden="true" size={16} /> Add Goal
        </button>
      </div>

      {formOpen && (
        <form onSubmit={(event) => void saveGoal(event)} className="mb-5 space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">{editingGoalId ? 'Edit savings goal' : 'New savings goal'}</h3>
          <label className="block text-xs font-medium text-slate-500">
            Goal name
            <input autoFocus required maxLength={70} value={name} onChange={(event) => setName(event.target.value)} placeholder="Emergency fund, holiday…" className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-500">
              Target (₹)
              <input required inputMode="decimal" value={targetAmount} onChange={(event) => setTargetAmount(event.target.value)} placeholder="0.00" className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Target date
              <input required type="date" min={`${selectedYear}-01-01`} max={`${selectedYear}-12-31`} value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-900" />
            </label>
          </div>
          <div className="flex gap-2">
            {editingGoalId && (
              <button type="button" disabled={saving} onClick={cancelEditingGoal} className="min-h-11 flex-1 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700">
                Cancel
              </button>
            )}
            <button type="submit" disabled={saving} className="min-h-11 flex-1 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white disabled:bg-slate-300">
              {saving ? 'Saving…' : editingGoalId ? 'Update Goal' : 'Save Goal'}
            </button>
          </div>
        </form>
      )}

      {(error || notice) && (
        <p role={error ? 'alert' : 'status'} className={`mb-4 rounded-lg px-3 py-2 text-sm ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {error || notice}
        </p>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading savings goals…</p>
      ) : yearGoals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center">
          <Target aria-hidden="true" className="mx-auto mb-3 text-slate-400" size={26} />
          <p className="font-medium text-slate-800">No {selectedYear} goals yet</p>
          <p className="mt-2 text-sm text-slate-500">Add a savings goal to track progress and monthly targets.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {yearGoals.map((goal) => {
            const progress = goal.targetAmountPaise > 0
              ? goal.currentPaise / goal.targetAmountPaise * 100
              : 0
            const remainingPaise = Math.max(0, goal.targetAmountPaise - goal.currentPaise)
            const today = getTodayDateStr()
            const monthsRemaining = monthsThroughTargetDate(today, goal.targetDate)
            const requiredMonthlyPaise = monthsRemaining > 0
              ? Math.ceil(remainingPaise / monthsRemaining)
              : null
            return (
              <article key={goal.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-slate-900">{goal.name}</h3>
                    <p className="mt-1 text-xs text-slate-500">Target date · {formatDate(goal.targetDate)}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => void addContribution(goal)}
                      className="min-h-9 rounded-lg bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      + Add Contribution
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditingGoal(goal)}
                      aria-label={`Edit ${goal.name} goal`}
                      className="min-h-9 rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                    >
                      <Pencil aria-hidden="true" size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteGoal(goal)}
                      aria-label={`Delete ${goal.name} goal`}
                      className="min-h-9 rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 aria-hidden="true" size={16} />
                    </button>
                  </div>
                </div>
                <div className="mt-4 flex items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold tabular-nums text-slate-900">
                    {formatINR(goal.currentPaise)} <span className="font-normal text-slate-400">/</span> {formatINR(goal.targetAmountPaise)}
                  </p>
                  <p className="text-xs font-semibold tabular-nums text-slate-500">{Math.round(progress)}%</p>
                </div>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-label={`${goal.name} progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(100, Math.round(progress))}
                >
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, progress)}%` }} />
                </div>
                <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Required monthly savings: <strong className="tabular-nums text-slate-900">
                    {remainingPaise === 0
                      ? formatINR(0)
                      : requiredMonthlyPaise === null
                        ? 'Target date passed'
                        : `${formatINR(requiredMonthlyPaise)} / month`}
                  </strong>
                </p>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

function monthsThroughTargetDate(todayString: string, targetDateString: string): number {
  if (targetDateString < todayString) return 0
  const [year, month] = targetDateString.split('-').map(Number)
  const [todayYear, todayMonth] = todayString.split('-').map(Number)
  return Math.max(1, (year - todayYear) * 12 + month - todayMonth + 1)
}

function formatDate(dateString: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${dateString}T00:00:00`))
}
