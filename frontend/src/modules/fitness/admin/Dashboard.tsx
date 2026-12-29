import { Building2, CalendarDays, ClipboardList, Grid2x2, Hourglass, IndianRupee, ListOrdered, Users } from 'lucide-react'
import { adminSummarySchema } from '@shared/contracts/fitness/admin'
import { MetricGrid } from '../../../admin/metrics'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees } from './parts'

const fetchSummary = () => api('/summary', adminSummarySchema)
const to = (slug: string) => `/admin/modules/fitness/${slug}`

export function DashboardPage() {
  const state = useLoad(fetchSummary)
  return (
    <LoadState {...state}>
      {(s) => (
        <MetricGrid
          title="Fitness & Sports"
          note="All figures are as of now"
          className="xl:grid-cols-4"
          metrics={[
            { title: 'Total sales', value: rupees(s.salesPaise), helper: 'Paid less refunds, since the start', icon: IndianRupee, colour: 'emerald', to: to('payouts') },
            { title: 'Active members', value: s.activeMembers, helper: 'Frozen ones included', icon: Users, colour: 'purple', to: to('memberships') },
            { title: 'Gym partners', value: s.venues, helper: 'Customers can see them', icon: Building2, colour: 'blue', to: to('venues') },
            { title: 'Joining requests', value: s.waitingVenues, helper: 'Waiting for approval', icon: Hourglass, colour: 'amber', to: to('venues/joining-request') },
            { title: 'Added services', value: s.waitingServices, helper: 'Gym partners that wait for them', icon: Grid2x2, colour: 'amber', to: to('venues/joining-request?tab=services') },
            { title: 'Upcoming classes', value: s.upcomingClasses, helper: 'On all timetables', icon: CalendarDays, colour: 'blue', to: to('bookings') },
            { title: 'Upcoming bookings', value: s.upcomingBookings, helper: 'Confirmed', icon: ClipboardList, colour: 'emerald', to: to('bookings') },
            { title: 'Waitlisted', value: s.waitlisted, helper: 'Waiting for a place', icon: ListOrdered, colour: 'amber', to: to('bookings?status=waitlisted') },
          ]}
        />
      )}
    </LoadState>
  )
}
