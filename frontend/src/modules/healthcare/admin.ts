import {
  Ambulance, CalendarDays, ChartNoAxesCombined, CreditCard, HandCoins, HeartPulse, Hospital, Image, LayoutDashboard, Settings, Smartphone, Star, Stethoscope, TicketPercent, Wallet,
} from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { AmbulancesPage } from './admin/Ambulances'
import { AppointmentsPage, DashboardPage } from './admin/Appointments'
import { BannersPage } from './admin/Banners'
import { CouponsPage } from './admin/Coupons'
import { DoctorsPage } from './admin/Doctors'
import { HomePage } from './admin/HomePage'
import { OffersPage } from './admin/Offers'
import { AllPaymentsPage, ClinicPaymentsPage, RefundsPage } from './admin/Payments'
import { SettlementsPage, WithdrawalsPage } from './admin/Payouts'
import { PlacesPage } from './admin/Places'
import { ReportsPage } from './admin/Reports'
import { ReviewsPage } from './admin/Reviews'
import { SettingsPage } from './admin/Settings'

/* The menu of the Healthcare admin. Every page reads the module's API. */
export const healthcareAdmin: ModuleAdmin = {
  id: 'healthcare',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Appointments']],
    ['PEOPLE', ['Doctors', 'Home Care and Check-ups', 'Ambulances', 'Clinics and Hospitals', 'Ratings & Reviews']],
    ['FINANCE & SETTLEMENTS', ['Payments', 'Clinic Settlements', 'Withdrawal Requests']],
    ['PROMOTIONS', ['Coupons & Discounts', 'Banners', 'App Home Page']],
    ['REPORTS', ['Reports & Analytics']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'appointments', label: 'Appointments', icon: CalendarDays, Content: AppointmentsPage },
    { slug: 'doctors', label: 'Doctors', icon: Stethoscope, Content: DoctorsPage },
    { slug: 'offers', label: 'Home Care and Check-ups', icon: HeartPulse, Content: OffersPage },
    { slug: 'ambulances', label: 'Ambulances', icon: Ambulance, Content: AmbulancesPage },
    { slug: 'banners', label: 'Banners', icon: Image, Content: BannersPage },
    { slug: 'app-home', label: 'App Home Page', icon: Smartphone, Content: HomePage },
    { slug: 'reviews', label: 'Ratings & Reviews', icon: Star, Content: ReviewsPage },
    { slug: 'settlements', label: 'Clinic Settlements', icon: Wallet, Content: SettlementsPage },
    { slug: 'withdrawals', label: 'Withdrawal Requests', icon: HandCoins, Content: WithdrawalsPage },
    { slug: 'coupons', label: 'Coupons & Discounts', icon: TicketPercent, Content: CouponsPage },
    { slug: 'reports', label: 'Reports & Analytics', icon: ChartNoAxesCombined, Content: ReportsPage },
    { slug: 'settings', label: 'Settings', icon: Settings, Content: SettingsPage },
  ],
  groups: [
    {
      label: 'Payments',
      icon: CreditCard,
      pages: [
        { slug: 'payments', label: 'All Payments', Content: AllPaymentsPage },
        { slug: 'payments/clinic', label: 'Paid at the Clinic', Content: ClinicPaymentsPage },
        { slug: 'payments/refunds', label: 'Refunds', Content: RefundsPage },
      ],
    },
    {
      label: 'Clinics and Hospitals',
      icon: Hospital,
      pages: [
        { slug: 'places', label: 'All Clinics', Content: PlacesPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('healthcare') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('healthcare') },
      ],
    },
  ],
}
