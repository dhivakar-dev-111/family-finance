import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Flag, LayoutDashboard, LogOut, Plus } from 'lucide-react'
import { AiAssistantDrawer } from './components/AIAssistantDrawer'
import { BudgetTab } from './components/BudgetTab'
import { CsvBackupButton } from './components/CsvBackupButton'
import { GoalsTab } from './components/GoalsTab'
import { LoginScreen } from './components/LoginScreen'
import { QuickAddTab } from './components/QuickAddTab'
import { useAuth } from './context/useAuth'
import { getMonthKey, getTodayDateStr } from './lib/format'
import { postDueRecurringTransactions } from './lib/recurringAutoPost'
import { removeLegacyScopeFields } from './lib/removeLegacyScope'
import { seedCategories } from './lib/seedCategories'
import { useMonthData } from './hooks/useMonthData'
import type { EntryFilterMode } from './types/finance'
import { PendingInviteBanner } from './components/PendingInviteBanner'
import { WorkspaceModal } from './components/WorkspaceModal'
import { GmailCallbackNotice } from './components/GmailCallbackNotice'

type Tab = 'Add' | 'Budget' | 'Goals'

const tabs: { label: Tab; icon: typeof Plus }[] = [
  { label: 'Add', icon: Plus },
  { label: 'Budget', icon: LayoutDashboard },
  { label: 'Goals', icon: Flag },
]

function shiftMonth(monthKey: string, offset: number): string {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1 + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function App() {
  const { user, status, signOutUser, workspace, activeWorkspaceId, memberCount, workspaceLoading } = useAuth()
  const [activeTab, setActiveTab] = useState<Tab>('Add')
  const [monthKey, setMonthKey] = useState(() => getMonthKey(getTodayDateStr()))
  const [filterMode, setFilterMode] = useState<EntryFilterMode>('self')
  const [budgetFilterMode, setBudgetFilterMode] = useState<EntryFilterMode>('self')
  const [personEmail, setPersonEmail] = useState('')
  const [seedFailure, setSeedFailure] = useState<{ uid: string; message: string } | null>(null)
  const [recurringFailure, setRecurringFailure] = useState<{ uid: string; message: string } | null>(null)
  const [scopeMigrationFailure, setScopeMigrationFailure] = useState<{ uid: string; message: string } | null>(null)
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false)
  const [expenseRefreshNonce, setExpenseRefreshNonce] = useState(0)
  useEffect(() => {
    setFilterMode(memberCount <= 1 ? 'self' : 'all')
  }, [memberCount])
  const selectedPersonEmail =
    personEmail || user?.email || ''
  const activeFilterMode = activeTab === 'Budget' ? budgetFilterMode : filterMode
  const transactionUserEmail = activeFilterMode === 'all'
    ? null
    : activeFilterMode === 'person'
      ? selectedPersonEmail || user?.email || null
      : user?.email ?? null
  const { categories, transactions, loading, error } = useMonthData(
    monthKey,
    status === 'authenticated',
    transactionUserEmail,
    activeWorkspaceId,
    expenseRefreshNonce,
  )

  useEffect(() => {
    if (status !== 'authenticated' || !activeWorkspaceId) return
    const uid = user?.uid
    if (!uid) return
    let isActive = true
    void seedCategories(activeWorkspaceId).catch((seedFailure: unknown) => {
      if (isActive) {
        setSeedFailure({
          uid,
          message: seedFailure instanceof Error
            ? seedFailure.message
            : 'Could not initialize household categories.',
        })
      }
    })
    return () => {
      isActive = false
    }
  }, [status, user, activeWorkspaceId])
  const seedError =
    seedFailure && seedFailure.uid === user?.uid ? seedFailure.message : null
  useEffect(() => {
    if (status !== 'authenticated' || !user?.uid || !activeWorkspaceId) return
    let isActive = true
    void postDueRecurringTransactions(user, activeWorkspaceId).catch((postingError: unknown) => {
      if (isActive) {
        setRecurringFailure({
          uid: user.uid,
          message: postingError instanceof Error
            ? postingError.message
            : 'Could not post due recurring transactions.',
        })
      }
    })
    return () => {
      isActive = false
    }
  }, [status, user, activeWorkspaceId])
  const recurringError =
    recurringFailure && recurringFailure.uid === user?.uid ? recurringFailure.message : null
  useEffect(() => {
    if (status !== 'authenticated' || !user?.uid || !activeWorkspaceId) return
    const loggedByEmail = user.email
    let isActive = true
    const migration = loggedByEmail
      ? removeLegacyScopeFields(loggedByEmail, activeWorkspaceId)
      : Promise.reject(new Error('Your signed-in account email is unavailable.'))
    void migration.catch((migrationError: unknown) => {
      if (isActive) {
        setScopeMigrationFailure({
          uid: user.uid,
          message: migrationError instanceof Error
            ? migrationError.message
            : 'Could not remove legacy transaction scope fields.',
        })
      }
    })
    return () => {
      isActive = false
    }
  }, [status, user, activeWorkspaceId])
  const scopeMigrationError =
    scopeMigrationFailure && scopeMigrationFailure.uid === user?.uid
      ? scopeMigrationFailure.message
      : null

  if (status === 'loading' || workspaceLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Loading your household…
      </main>
    )
  }

  if (status !== 'authenticated' || !user) {
    return <LoginScreen />
  }

  const userInitial = user.displayName?.trim().charAt(0) || user.email?.trim().charAt(0) || '?'

  return (
    <div className="mx-auto min-h-screen max-w-[480px] bg-slate-50 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="flex min-h-16 items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-slate-900">{workspace?.name || 'Personal Finance'}</h1>
            <div className="mt-1 flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setMonthKey((month) => shiftMonth(month, -1))}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowLeft aria-hidden="true" size={15} />
              </button>
              <span className="min-w-18 text-center text-xs font-medium tabular-nums text-slate-600">
                &lt; {monthKey} &gt;
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setMonthKey((month) => shiftMonth(month, 1))}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowRight aria-hidden="true" size={15} />
              </button>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CsvBackupButton
              monthKey={monthKey}
              transactions={transactions}
              categories={categories}
              loggedByEmail={transactionUserEmail}
            />
            <button
              type="button"
              onClick={() => setWorkspaceModalOpen(true)}
              title="Workspace settings"
              aria-label={user.displayName || user.email || 'Signed-in user'}
              className="relative flex size-9 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold uppercase text-slate-700"
            >
              {userInitial}
            </button>
            <button
              type="button"
              onClick={() => void signOutUser()}
              aria-label="Sign out"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut aria-hidden="true" size={18} />
            </button>
          </div>
        </div>
      </header>

      <PendingInviteBanner />
      <GmailCallbackNotice />

      {(recurringError || scopeMigrationError) && (
        <div className="mx-4 mt-3 space-y-2">
          {recurringError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              Recurring transaction sync failed: {recurringError}
            </p>
          )}
          {scopeMigrationError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              Legacy scope migration failed: {scopeMigrationError}
            </p>
          )}
        </div>
      )}

      <main className="px-5 py-7">
        {activeTab === 'Add' && (
          <QuickAddTab
            categories={categories}
            transactions={transactions}
            monthKey={monthKey}
            loading={loading}
            dataError={error}
            seedError={seedError}
            filterMode={filterMode}
            onFilterModeChange={setFilterMode}
            allowedEmails={workspace?.memberEmails ?? []}
            personEmail={selectedPersonEmail}
            onPersonChange={setPersonEmail}
          />
        )}
        {activeTab === 'Budget' && (
          <BudgetTab
            categories={categories}
            transactions={transactions}
            monthKey={monthKey}
            loading={loading}
            dataError={error}
            filterMode={budgetFilterMode}
            onFilterModeChange={setBudgetFilterMode}
            allowedEmails={workspace?.memberEmails ?? []}
            personEmail={selectedPersonEmail}
            onPersonChange={setPersonEmail}
          />
        )}
        {activeTab === 'Goals' && <GoalsTab selectedMonth={monthKey} />}
      </main>

      <WorkspaceModal open={workspaceModalOpen} onClose={() => setWorkspaceModalOpen(false)} />

      <AiAssistantDrawer
        categories={categories}
        selectedMonth={monthKey}
        user={user}
        activeWorkspaceId={activeWorkspaceId}
        onExpenseCreated={() => setExpenseRefreshNonce((current) => current + 1)}
      />

      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto flex min-h-16 max-w-[480px] items-center justify-around">
          {tabs.map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              aria-current={activeTab === label ? 'page' : undefined}
              onClick={() => setActiveTab(label)}
              className={`flex min-w-20 flex-col items-center gap-1 rounded-xl px-3 py-2 text-xs font-medium transition ${
                activeTab === label ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon aria-hidden="true" size={20} />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}

export default App
