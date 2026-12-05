import { useState } from 'react'
import { Building2, LockKeyhole } from 'lucide-react'
import { useAuth } from '../auth/useAuth.js'

function Login() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login({ email, password })
    } catch (loginError) {
      setError(loginError.message || 'Unable to sign in. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f9fc] px-4 py-10 text-slate-900">
      <section className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-7 shadow-sm shadow-slate-200/50 sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-200">
            <Building2 size={21} />
          </span>
          <span className="text-lg font-bold tracking-tight">
            campus<span className="text-blue-600">connect</span>
          </span>
        </div>

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
          Campus portal
        </p>
        <h1 className="text-2xl font-bold tracking-tight">Sign in to continue</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Use your campus account to access Campus Connect.
        </p>

        <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-xs font-semibold text-slate-600">
            Email
            <input
              autoComplete="username"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-normal text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@bmsit.in"
              required
              type="email"
              value={email}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Password
            <span className="relative mt-1.5 block">
              <LockKeyhole
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                size={15}
              />
              <input
                autoComplete="current-password"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-sm font-normal text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:ring-4 focus:ring-blue-50"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                type="password"
                value={password}
              />
            </span>
          </label>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3.5 py-3 text-xs text-rose-700" role="alert">
              {error}
            </p>
          )}

          <button
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            disabled={loading}
            type="submit"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}

export default Login
