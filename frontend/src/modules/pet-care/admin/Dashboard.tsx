import { BedDouble, BellRing, CalendarCheck, CameraOff, CalendarClock, Dog, Hourglass, IndianRupee, PawPrint, Percent, Siren, Stethoscope } from 'lucide-react'
import { adminSummarySchema } from '@shared/contracts/pet-care/admin'
import { MetricGrid } from '../../../admin/metrics'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees } from './parts'

const fetchSummary = () => api('/summary', adminSummarySchema)
const to = (slug: string) => `/admin/modules/pet-care/${slug}`

export function DashboardPage() {
  const state = useLoad(fetchSummary)
  return (
    <LoadState {...state}>
      {(s) => (
        <MetricGrid
          title="Pet Care"
          note="All figures are as of now"
          className="xl:grid-cols-4"
          metrics={[
            { title: 'Problems', value: s.openIncidents, helper: 'Reports not closed yet', icon: Siren, colour: 'red', to: to('incidents') },
            { title: 'Visits today', value: s.bookingsToday, helper: 'Vets, clinics and groomers', icon: CalendarCheck, colour: 'indigo', to: to('bookings') },
            { title: 'Walks today', value: s.walksToday, helper: 'Dog walks', icon: Dog, colour: 'cyan', to: to('walks') },
            { title: 'Pets staying', value: s.staying, helper: 'In boarding and daycare', icon: BedDouble, colour: 'blue', to: to('stays') },
            { title: 'No update today', value: s.missingUpdates, helper: 'Call the partner', icon: CameraOff, colour: 'red', to: to('missing-updates') },
            { title: 'Sold', value: rupees(s.soldPaise), helper: 'All finished work', icon: IndianRupee, colour: 'emerald', to: to('payouts') },
            { title: 'Commission', value: rupees(s.commissionPaise), helper: 'What we keep of it', icon: Percent, colour: 'orange', to: to('payouts') },
            { title: 'Requests', value: s.waitingProviders, helper: 'Waiting for approval', icon: Hourglass, colour: 'amber', to: to('partners/joining-request') },
            { title: 'Partners', value: s.providers, helper: 'Customers can see them', icon: Stethoscope, colour: 'blue', to: to('partners') },
            { title: 'Expiring papers', value: s.endingRegistrations, helper: 'Ended or in 30 days', icon: CalendarClock, colour: 'purple', to: to('partners') },
            { title: 'Pets', value: s.pets, helper: 'Added by customers', icon: PawPrint, colour: 'pink', to: to('partners') },
            ...s.alerts.map(({ title, helper, value, page, isUrgent }) => ({ title, value, helper, icon: BellRing, colour: isUrgent && value ? ('red' as const) : ('cyan' as const), to: to(page) })),
          ]}
        />
      )}
    </LoadState>
  )
}
