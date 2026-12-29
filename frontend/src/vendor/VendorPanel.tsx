import { useEffect } from 'react'
import { Dumbbell, Warehouse, type LucideIcon } from 'lucide-react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { FitnessVendor } from '../modules/fitness/vendor'
import { WarehousingVendor } from '../modules/warehousing/vendor'
import { VendorLoginPage } from './LoginPage'
import { signOut, useVendor } from './session'

/** PLUG A MODULE IN HERE, with a route below. The id is the one of its API. */
const businesses: { id: string; label: string; note: string; icon: LucideIcon }[] = [
  { id: 'fitness', label: 'Fitness & Sports', note: 'Your gym or studio: classes, members and check-in.', icon: Dumbbell },
  { id: 'warehousing', label: 'Warehousing', note: 'Store and ship your goods, or run a warehouse.', icon: Warehouse },
]
const KEY = 'infinity.vendor.business'

/** The web panel of partners. The server is the real gate; this only decides which screen to draw. */
export function VendorPanel() {
  const account = useVendor()
  const { pathname } = useLocation()
  const open = businesses.find(({ id }) => pathname.startsWith(`/vendor/${id}`))?.id
  useEffect(() => {
    if (open) localStorage.setItem(KEY, open)
  }, [open])

  if (!account) return <VendorLoginPage />
  const last = businesses.find(({ id }) => id === localStorage.getItem(KEY))?.id
  return (
    <Routes>
      <Route path="fitness/*" element={<FitnessVendor key={account.id} account={account} />} />
      <Route path="warehousing/*" element={<WarehousingVendor key={account.id} account={account} />} />
      <Route path="businesses" element={<Businesses />} />
      {/* Next time the panel opens where it was left. */}
      <Route path="*" element={<Navigate to={`/vendor/${last ?? 'businesses'}`} replace />} />
    </Routes>
  )
}

function Businesses() {
  return (
    <main className="min-h-dvh bg-slate-100 px-4 py-16 text-slate-900">
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold">Which business do you want to open?</h1>
        <div className="grid gap-4 sm:grid-cols-2">
          {businesses.map(({ id, label, note, icon: Icon }) => (
            <Link key={id} to={`/vendor/${id}`} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:border-slate-400">
              <Icon className="size-6 text-blue-600" />
              <p className="mt-3 font-bold">{label}</p>
              <p className="mt-1 text-sm text-slate-500">{note}</p>
            </Link>
          ))}
        </div>
        <p className="text-sm text-slate-500">
          Other businesses are in the Infinity Vendor app. <button type="button" className="underline" onClick={() => void signOut()}>Log out</button>
        </p>
      </div>
    </main>
  )
}
