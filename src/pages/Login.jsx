import { useState } from "react";
import { Building2, LockKeyhole } from "lucide-react";
import { useAuth } from "../auth/useAuth.js";

function Login({ onContinueAsVisitor }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login({ email, password });
    } catch (loginError) {
      setError(loginError.message || "Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login-shell flex min-h-screen items-center justify-center bg-app px-4 py-10 text-primary">
      <section className="page-enter w-full max-w-md rounded-3xl border border-line bg-surface p-7 shadow-sm sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-fill text-white shadow-sm ">
            <Building2 size={21} />
          </span>
          <span className="brand-name text-lg font-bold tracking-tight">
            campus<span className="text-brand">connect</span>
          </span>
        </div>

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
          Campus portal
        </p>
        <h1 className="text-2xl font-bold tracking-tight">
          Sign in to continue
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Your campus, one tap away.
        </p>

        <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-xs font-semibold text-muted">
            Email
            <input
              autoComplete="username"
              className="mt-1.5 h-11 w-full rounded-xl border border-line bg-elevated px-3.5 text-sm font-normal text-primary outline-none transition placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@bmsit.in"
              required
              type="email"
              value={email}
            />
          </label>
          <label className="block text-xs font-semibold text-muted">
            Password
            <span className="relative mt-1.5 block">
              <LockKeyhole
                aria-hidden="true"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
                size={15}
              />
              <input
                autoComplete="current-password"
                className="h-11 w-full rounded-xl border border-line bg-elevated pl-10 pr-3.5 text-sm font-normal text-primary outline-none transition placeholder:text-faint focus:border-brand-accent focus:ring-4 focus:ring-brand"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                type="password"
                value={password}
              />
            </span>
          </label>

          {error && (
            <p
              className="rounded-xl bg-status-unavailable/10 px-3.5 py-3 text-xs text-status-unavailable"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-brand-fill px-4 text-sm font-semibold text-white transition hover:bg-brand-hover focus-visible:ring-4 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted"
            disabled={loading}
            type="submit"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <div className="mt-5 border-t border-line pt-5">
          <p className="mb-3 text-center text-xs leading-5 text-muted">
            Exploring the college? See the campus map and ask our assistant, no account needed.
          </p>
          <button
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-primary transition hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
            onClick={onContinueAsVisitor}
            type="button"
          >
            Continue as visitor
          </button>
        </div>
      </section>
    </main>
  );
}

export default Login;
