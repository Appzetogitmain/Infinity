import { Building2, CalendarDays, ChartColumn, Dumbbell, Images, LayoutDashboard, TicketPercent, Users, Wallet } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage } from '../../admin/partners/PartnerApplications'
import { ActivitiesPage } from './admin/Activities'
import { DashboardPage } from './admin/Dashboard'
import { PayoutsPage } from './admin/Payouts'
import { BookingsPage, MembershipsPage } from './admin/Sales'
import { TrainersPage } from './admin/Trainers'
import { CouponsPage, PackagesPage, ReportsPage } from './admin/Services'
import { JoiningRequestsPage } from './admin/Requests'
import { VenuesPage } from './admin/Venues'

/** Single pages are links and the others are groups. Both stand under the headings below, as in Food. */
export const fitnessAdmin: ModuleAdmin = {
  id: 'fitness',
  headings: [
    ['', ['Dashboard']],
    ['GYM PARTNER MANAGEMENT', ['Gym Partners', 'Trainers & Coaches']],
    ['BOOKING MANAGEMENT', ['Bookings']],
    ['MEMBERSHIP MANAGEMENT', ['Memberships']],
    ['TRANSACTION MANAGEMENT', ['Gym Partner Payouts']],
    ['PROMOTIONS MANAGEMENT', ['Coupons & Discounts', 'Activities & Pictures']],
    ['REPORT MANAGEMENT', ['Fitness Reports']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'trainers', label: 'Trainers & Coaches', icon: Dumbbell, Content: TrainersPage },
    { slug: 'bookings', label: 'Bookings', icon: CalendarDays, Content: BookingsPage },
    { slug: 'payouts', label: 'Gym Partner Payouts', icon: Wallet, Content: PayoutsPage },
    { slug: 'coupons', label: 'Coupons & Discounts', icon: TicketPercent, Content: CouponsPage },
    { slug: 'activities', label: 'Activities & Pictures', icon: Images, Content: ActivitiesPage },
    { slug: 'reports', label: 'Fitness Reports', icon: ChartColumn, Content: ReportsPage },
  ],
  groups: [
    {
      label: 'Gym Partners',
      icon: Building2,
      pages: [
        { slug: 'venues', label: 'All Gym Partners', Content: VenuesPage },
        { slug: 'venues/joining-request', label: 'Joining Requests', Content: JoiningRequestsPage },
        { slug: 'partner-documents', label: 'Papers to Ask For', Content: partnerDocumentsPage('fitness') },
      ],
    },
    {
      label: 'Memberships',
      icon: Users,
      pages: [
        { slug: 'memberships', label: 'All Memberships', Content: MembershipsPage },
        { slug: 'packages', label: 'Packages & Batches', Content: PackagesPage },
      ],
    },
  ],
}
