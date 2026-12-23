import { Loader2, Terminal } from 'lucide-react'
import { developerSession } from '../shell/session'
import { useSignIn } from '../shell/useSignIn'

const field =
  'w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white outline-none focus:border-neutral-400 disabled:opacity-60'

export function DeveloperLoginPage() {
  const { email, setEmail, password, setPassword, error, busy, submit } =
    useSignIn(developerSession)

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-950 p-4">
      <form
        onSubmit={submit}
        noValidate
        className="w-full max-w-sm space-y-4 rounded-2xl border border-neutral-800 bg-neutral-900 p-6"
      >
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Terminal className="size-5" /> Developer Panel
          </h1>
          <p className="mt-1 text-sm text-neutral-400">For accounts with developer access only.</p>
        </div>
        <label className="block space-y-1">
          <span className="text-xs text-neutral-400">Email</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
            className={field}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-neutral-400">Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            className={field}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-neutral-900 disabled:opacity-60"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          Sign in
        </button>
      </form>
    </div>
  )
}
