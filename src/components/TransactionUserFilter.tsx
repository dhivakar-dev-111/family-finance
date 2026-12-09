import type { EntryFilterMode } from '../types/finance'
import { useAuth } from '../context/useAuth'

interface TransactionUserFilterProps {
  label?: string
  className?: string
  mode: EntryFilterMode
  onModeChange: (mode: EntryFilterMode) => void
  allowedEmails: string[]
  personEmail: string
  onPersonChange: (email: string) => void
}

export function TransactionUserFilter({
  label = 'Show transactions',
  className = 'mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2',
  mode,
  onModeChange,
  allowedEmails,
  personEmail,
  onPersonChange,
}: TransactionUserFilterProps) {
  const { memberCount } = useAuth()
  if (memberCount <= 1) return null
  return (
    <div className={className}>
      <label className="text-xs font-medium text-slate-500">
        {label}
        <select
          value={mode}
          onChange={(event) => onModeChange(event.target.value as EntryFilterMode)}
          className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
        >
          <option value="self">My entries</option>
          <option value="all">All users</option>
          <option value="person">Specific person</option>
        </select>
      </label>
      {mode === 'person' && (
        <label className="text-xs font-medium text-slate-500">
          Person
          <select
            value={personEmail}
            onChange={(event) => onPersonChange(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
          >
            {allowedEmails.map((email) => (
              <option key={email} value={email}>{email}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
