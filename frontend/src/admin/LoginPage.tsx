import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useState } from 'react'
import modules from '@shared/contracts/modules.json'
import { useLogo } from '../shell/brand'
import { adminSession } from '../shell/session'
import { useSignIn } from '../shell/useSignIn'

const name = 'Infinity'
const input =
  'h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm outline-none placeholder:text-neutral-400 focus-visible:border-neutral-500 focus-visible:ring-2 focus-visible:ring-[#c2410c]/20 disabled:opacity-60'
const mark = 'flex size-10 items-center justify-center rounded-lg text-lg font-semibold'

/** Admin sign-in: charcoal brand panel (wide screens) beside a plain form column. */
export function AdminLoginPage() {
  const { email, setEmail, password, setPassword, error, busy, submit } = useSignIn(adminSession)
  const [shown, setShown] = useState(false)
  const logo = useLogo()
  /** The saved logo, or the sign of infinity until there is one. */
  const brandMark = (colours: string) =>
    logo ? <img src={logo} alt="" className="size-10 rounded-lg bg-white object-contain" /> : <span className={`${mark} ${colours}`}>∞</span>

  return (
    <div className="grid min-h-screen bg-white text-neutral-900 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {error && (
        <p
          role="alert"
          className="fixed top-4 right-4 z-10 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm text-[#b42318] shadow-lg"
        >
          {error}
        </p>
      )}

      <aside className="hidden flex-col justify-between gap-8 bg-[#171717] px-12 py-10 text-[#fafafa] lg:flex">
        <div className="flex items-center gap-3">
          {brandMark('bg-white text-neutral-900')}
          <span className="text-base font-medium">{name}</span>
        </div>

        <div className="max-w-sm">
          <p className="text-sm text-[#8f8f8f]">Admin console</p>
          <h1 className="mt-3 text-3xl leading-tight font-medium tracking-tight">
            Every order, ride and booking, run from one place
          </h1>
          <ul className="mt-8 border-t border-white/10">
            {modules.map((module, index) => (
              <li key={module.id} className="flex items-baseline gap-4 border-b border-white/10 py-2">
                <span className="w-5 font-mono text-xs text-[#8f8f8f] tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="text-sm font-medium">{module.name}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="flex items-center gap-2 text-xs text-[#8f8f8f]">
          <span className="size-1.5 rounded-full bg-[#f07a3e]" />
          For {name} staff only
        </p>
      </aside>

      <main className="flex min-h-screen flex-col px-6 py-10 sm:px-12">
        <div className="flex items-center gap-3 lg:hidden">
          {brandMark('bg-neutral-900 text-white')}
          <span className="text-base font-medium">{name}</span>
        </div>

        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-[360px] py-12">
            <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
            <p className="mt-2 text-sm text-neutral-500">Use your admin email and password</p>

            <form onSubmit={submit} noValidate className="mt-8 space-y-5">
              <label className="block space-y-2">
                <span className="block text-sm font-medium text-neutral-800">Email</span>
                <input
                  type="email"
                  autoComplete="username"
                  placeholder="admin@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  className={input}
                />
              </label>

              <div className="space-y-2">
                <label htmlFor="password" className="block text-sm font-medium text-neutral-800">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={shown ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                    className={`${input} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShown(!shown)}
                    aria-label={shown ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-neutral-400 hover:text-neutral-800"
                  >
                    {shown ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#c2410c] text-sm font-medium text-white hover:bg-[#9a3412] disabled:opacity-60"
              >
                {busy && <Loader2 size={16} className="animate-spin" />}
                {busy ? 'Signing in' : 'Sign in'}
              </button>
            </form>
          </div>
        </div>

        <p className="text-xs text-neutral-400">
          © {new Date().getFullYear()} {name}
        </p>
      </main>
    </div>
  )
}
