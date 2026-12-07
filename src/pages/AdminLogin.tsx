import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, LoaderCircle, ShieldCheck } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

export default function AdminLogin() {
  const {
    session,
    profile,
    loading: authLoading,
    message: authMessage,
    signIn,
    clearMessage,
  } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoaderCircle aria-label="Checking your account" className="animate-spin text-slate-500" />
      </main>
    )
  }

  if (session && profile) return <Navigate to="/admin" replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setFormError(null)
    clearMessage()

    const error = await signIn(email.trim(), password)
    if (error) setFormError(error)
    setSubmitting(false)
  }

  const visibleError = formError ?? authMessage

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950"
        >
          <ShieldCheck aria-hidden="true" size={18} />
          Class Clearance Tracker
        </Link>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-950">
          Officer sign in
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Sign in with the account created for you by the Mayor.
        </p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block space-y-1.5 text-sm font-medium text-slate-800">
            Email
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-slate-500 focus:ring-4 focus:ring-slate-100"
            />
          </label>

          <label className="block space-y-1.5 text-sm font-medium text-slate-800">
            Password
            <span className="relative block">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 py-2 pl-3 pr-14 text-base outline-none focus:border-slate-500 focus:ring-4 focus:ring-slate-100"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((shown) => !shown)}
                className="absolute right-1 top-1 flex size-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                {showPassword ? (
                  <EyeOff aria-hidden="true" size={18} />
                ) : (
                  <Eye aria-hidden="true" size={18} />
                )}
              </button>
            </span>
          </label>

          {visibleError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm leading-5 text-rose-900"
            >
              {visibleError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-70"
          >
            {submitting && <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />}
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <Link
          to="/"
          className="mt-5 inline-flex min-h-11 items-center text-sm font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-950"
        >
          Back to public dashboard
        </Link>
      </section>
    </main>
  )
}
