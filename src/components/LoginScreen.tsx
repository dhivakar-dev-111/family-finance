import { ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/useAuth'

export function LoginScreen() {
  const { status, error, signIn } = useAuth()

  if (status === 'denied') {
    return (
      <main className="flex min-h-screen items-center justify-center px-6 py-12">
        <section className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <ShieldAlert aria-hidden="true" size={28} />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">
            Access Denied — Private Household App
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            This Google account isn’t on the household access list.
          </p>
        </section>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-slate-900 text-lg font-bold text-white">
            ₹
          </div>
          <p className="text-sm font-medium text-slate-500">Welcome to</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Family Finance 2027
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Sign in with an approved household Google account to continue.
          </p>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void signIn()}
          className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <GoogleMark />
          Continue with Google
        </button>
      </section>
    </main>
  )
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
      <path
        fill="#FFC107"
        d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15Z"
      />
      <path
        fill="#34A853"
        d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"
      />
      <path
        fill="#4A90E2"
        d="M12.6 27.7a12 12 0 0 1 0-7.4V15H5.8a20 20 0 0 0 0 18l6.8-5.3Z"
      />
      <path
        fill="#EA4335"
        d="M24 11.9c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4A20 20 0 0 0 5.8 15l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z"
      />
    </svg>
  )
}
