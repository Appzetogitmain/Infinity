import { useState } from 'react'
import { Building2, CalendarDays, CalendarX2, CreditCard, DoorOpen, House, Star, Ticket, Users, Wallet } from 'lucide-react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import type { AccountDto } from '@shared/contracts/accounts'
import { ownedVenueSchema, type OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { Panel, plainButton, smallControl } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { vendorApi } from '../../../vendor/session'
import { VendorLayout, type VendorPage } from '../../../vendor/VendorLayout'
import { ClosuresPage, EarningsPage, PlansPage, ReviewsPage } from './Business'
import { CheckInPage } from './CheckIn'
import { ClassesPage } from './Classes'
import { DetailsPage } from './Details'
import { HomePage } from './Home'
import { DayPassesPage, MembersPage } from './People'

const base = '/vendor/fitness'
const page = (path: string, label: string, icon: VendorPage['icon']): VendorPage => ({ to: path ? `${base}/${path}` : base, label, icon })
const plans = page('plans', 'Plans', CreditCard)
const details = page('details', 'Gym details', Building2)
const pages = [
  page('', 'Home', House), page('classes', 'Classes', CalendarDays), page('check-in', 'Check in', DoorOpen), page('members', 'Members', Users), page('day-passes', 'Day passes', Ticket),
  plans, page('closed-days', 'Closed days', CalendarX2), page('earnings', 'Earnings', Wallet), page('reviews', 'Ratings and reviews', Star), details,
]
const fetchVenues = () => vendorApi('/fitness/partner/venues', z.array(ownedVenueSchema))

/** Fitness & Sports (M07) for the owner of a gym or studio, on the web. It does the same as the Vendor app. */
export function FitnessVendor({ account }: { account: AccountDto }) {
  const state = useLoad(fetchVenues)
  const [venueId, setVenueId] = useState<string>()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isNew = pathname === `${base}/new`
  const venue = state.data?.find(({ id }) => id === venueId) ?? state.data?.[0]
  const isApproved = venue?.approvalStatus === 'approved'
  const title = isNew || !venue ? 'Your gym or studio' : (pages.find(({ to }) => to === pathname)?.label ?? 'Home')

  const saved = async (id: string) => {
    await state.reload()
    setVenueId(id)
    if (isNew) await navigate(base)
  }
  const top = state.data && state.data.length > 0 && (
    <div className="flex items-center gap-2">
      <select aria-label="Gym or studio" value={isNew ? '' : venue?.id} className={smallControl} onChange={(e) => { setVenueId(e.target.value); if (isNew) void navigate(base) }}>
        {isNew && <option value="">New gym or studio</option>}
        {state.data.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
      {!isNew && <button type="button" className={`${plainButton} h-9`} onClick={() => void navigate(`${base}/new`)}>Add one more</button>}
    </div>
  )
  return (
    <VendorLayout business="Fitness & Sports" pages={!venue ? [] : isApproved ? pages : [pages[0]!, plans, details]} title={title} top={top}>
      <LoadState {...state}>
        {() =>
          !venue || isNew ? (
            <DetailsPage key="new" account={account} onSaved={saved} />
          ) : (
            <div key={venue.id} className="space-y-6">
              {isApproved && !venue.isActive && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">An admin has switched this gym off. Customers cannot see it.</p>}
              <Routes>
                <Route path="plans" element={<PlansPage venue={venue} />} />
                <Route path="details" element={<DetailsPage account={account} venue={venue} onSaved={saved} />} />
                {isApproved ? (
                  <>
                    <Route index element={<HomePage venue={venue} />} />
                    <Route path="classes" element={<ClassesPage venue={venue} />} />
                    <Route path="check-in" element={<CheckInPage venue={venue} />} />
                    <Route path="members" element={<MembersPage venue={venue} />} />
                    <Route path="day-passes" element={<DayPassesPage venue={venue} />} />
                    <Route path="closed-days" element={<ClosuresPage venue={venue} />} />
                    <Route path="earnings" element={<EarningsPage venue={venue} />} />
                    <Route path="reviews" element={<ReviewsPage venue={venue} />} />
                  </>
                ) : (
                  <Route index element={<Waiting venue={venue} onCheck={state.reload} />} />
                )}
                <Route path="*" element={<Navigate to={base} replace />} />
              </Routes>
            </div>
          )
        }
      </LoadState>
    </VendorLayout>
  )
}

/** A gym that is not open yet: it waits for an admin, or was refused with a reason. */
function Waiting({ venue, onCheck }: { venue: OwnedVenueDto; onCheck: () => Promise<void> }) {
  const isRejected = venue.approvalStatus === 'rejected'
  return (
    <Panel
      title={isRejected ? 'Not approved' : 'Application received'}
      action={<button type="button" className={plainButton} onClick={() => void onCheck()}>Check again</button>}
    >
      <p className="text-sm text-slate-600">
        {isRejected ? `${venue.rejectionReason} Change the details to send it again.` : 'We are reviewing your gym. Customers can join and book once an admin approves it. You can add your plans while you wait.'}
      </p>
    </Panel>
  )
}
