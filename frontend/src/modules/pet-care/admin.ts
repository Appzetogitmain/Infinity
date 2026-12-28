import { CalendarCheck, IndianRupee, LayoutDashboard, Settings, Stethoscope } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { IncidentsPage, ReviewsPage } from './admin/Care'
import { DashboardPage } from './admin/Dashboard'
import { PayoutsPage, SettingsPage } from './admin/Money'
import { BookingsPage, WalksPage } from './admin/Orders'
import { MissingUpdatesPage, StaysPage } from './admin/Stays'
import { ApprovalsPage, PartnersPage } from './admin/Partners'

export const petCareAdmin: ModuleAdmin = {
  id: 'pet-care',
  links: [{ slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage }],
  groups: [
    {
      label: 'Bookings, Walks & Stays',
      icon: CalendarCheck,
      pages: [
        { slug: 'bookings', label: 'Vet & Grooming Bookings', Content: BookingsPage },
        { slug: 'walks', label: 'Dog Walks', Content: WalksPage },
        { slug: 'stays', label: 'Boarding & Daycare', Content: StaysPage },
        { slug: 'missing-updates', label: 'Missing Updates', Content: MissingUpdatesPage },
        { slug: 'incidents', label: 'Incident Desk', Content: IncidentsPage },
        { slug: 'reviews', label: 'Reviews', Content: ReviewsPage },
      ],
    },
    {
      label: 'Partners',
      icon: Stethoscope,
      pages: [
        { slug: 'partners', label: 'All Partners', Content: PartnersPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('pet-care') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('pet-care') },
        { slug: 'partners/joining-request', label: 'Partner Approvals', Content: ApprovalsPage },
      ],
    },
    {
      label: 'Money & Settings',
      icon: IndianRupee,
      pages: [
        { slug: 'payouts', label: 'Partner Payments', Content: PayoutsPage },
        { slug: 'settings', label: 'Prices & Rules', Content: SettingsPage },
      ],
    },
    {
      label: 'Support',
      icon: Settings,
      pages: [
        { slug: 'support-tickets', label: 'Support Tickets', Content: supportPage({ module: 'pet-care', kind: 'ticket', title: 'Support Tickets' }) },
        // Partners who applied before this module was built are in here too.
        { slug: 'contact-messages', label: 'Contact Messages', Content: supportPage({ module: 'pet-care', kind: 'enquiry', title: 'Contact Messages' }) },
      ],
    },
  ],
}
