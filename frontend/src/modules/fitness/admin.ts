import { Building2, CalendarDays, LayoutDashboard, Settings, Users, Wallet } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { ActivitiesPage } from './admin/Activities'
import { DashboardPage } from './admin/Dashboard'
import { PayoutsPage } from './admin/Payouts'
import { BookingsPage, MembershipsPage, WaitlistPage } from './admin/Sales'
import { TrainersPage } from './admin/Trainers'
import { CouponsPage, PackagesPage, ReportsPage, ServicesPage } from './admin/Services'
import { VenueApprovalsPage, VenuesPage } from './admin/Venues'

export const fitnessAdmin: ModuleAdmin = {
  id: 'fitness',
  links: [{ slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage }],
  groups: [
    {
      label: 'Gyms & Studios',
      icon: Building2,
      pages: [
        { slug: 'venues', label: 'All Venues', Content: VenuesPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('fitness') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('fitness') },
        { slug: 'services', label: 'Services', Content: ServicesPage },
        { slug: 'venues/joining-request', label: 'Venue Approvals', Content: VenueApprovalsPage },
        { slug: 'trainers', label: 'Trainers & Coaches', Content: TrainersPage },
      ],
    },
    {
      label: 'Classes & Day Passes',
      icon: CalendarDays,
      pages: [
        { slug: 'bookings', label: 'All Bookings', Content: BookingsPage },
        { slug: 'bookings/waitlist', label: 'Waitlist', Content: WaitlistPage },
        { slug: 'activities', label: 'Activities & Pictures', Content: ActivitiesPage },
      ],
    },
    { label: 'Memberships', icon: Users, pages: [{ slug: 'memberships', label: 'All Memberships', Content: MembershipsPage }, { slug: 'packages', label: 'Packages & Batches', Content: PackagesPage }] },
    { label: 'Finance & Settlements', icon: Wallet, pages: [{ slug: 'payouts', label: 'Venue Payouts', Content: PayoutsPage }, { slug: 'coupons', label: 'Coupons', Content: CouponsPage }, { slug: 'reports', label: 'Reports', Content: ReportsPage }] },
    {
      label: 'Support',
      icon: Settings,
      pages: [
        { slug: 'support-tickets', label: 'Support Tickets', Content: supportPage({ module: 'fitness', kind: 'ticket', title: 'Support Tickets' }) },
        { slug: 'contact-messages', label: 'Contact Messages', Content: supportPage({ module: 'fitness', kind: 'enquiry', title: 'Contact Messages' }) },
      ],
    },
  ],
}
