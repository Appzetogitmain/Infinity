import {
  Bike, CalendarDays, ChartNoAxesCombined, CreditCard, HandCoins, Image, LayoutDashboard, Package, Scissors, Settings, ShoppingBag, Star, TicketPercent, Wallet,
} from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { BannersPage } from './admin/Banners'
import { CouponsPage } from './admin/Coupons'
import { DeliveriesPage } from './admin/Deliveries'
import { ItemsPage } from './admin/Items'
import { AllPaymentsPage, RefundsPage, SalonPaymentsPage } from './admin/Payments'
import { SettlementsPage, WithdrawalsPage } from './admin/Payouts'
import { ReportsPage } from './admin/Reports'
import { ReviewsPage } from './admin/Reviews'
import { SalesPage } from './admin/Sales'
import { SalonRequestsPage, SalonsPage } from './admin/Salons'
import { SettingsPage } from './admin/Settings'
import { DashboardPage, VisitsPage } from './admin/Visits'

/** On Global > Settings > Cancellation Rules. */
export { BeautyCancellation } from './admin/Settings'

/* The menu of the Beauty admin. Every page reads the module's API. */
export const beautyAdmin: ModuleAdmin = {
  id: 'beauty',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Visits', 'Packages, products, courses', 'Product Deliveries', 'Items on sale']],
    ['SALON MANAGEMENT', ['Salons', 'Ratings & Reviews']],
    ['FINANCE & SETTLEMENTS', ['Payments', 'Salon Settlements', 'Withdrawal Requests']],
    ['PROMOTIONS', ['Coupons & Discounts', 'Banners']],
    ['REPORTS', ['Reports & Analytics']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'visits', label: 'Visits', icon: CalendarDays, Content: VisitsPage },
    { slug: 'sales', label: 'Packages, products, courses', icon: ShoppingBag, Content: SalesPage },
    { slug: 'deliveries', label: 'Product Deliveries', icon: Bike, Content: DeliveriesPage },
    { slug: 'items', label: 'Items on sale', icon: Package, Content: ItemsPage },
    { slug: 'banners', label: 'Banners', icon: Image, Content: BannersPage },
    { slug: 'reviews', label: 'Ratings & Reviews', icon: Star, Content: ReviewsPage },
    { slug: 'settlements', label: 'Salon Settlements', icon: Wallet, Content: SettlementsPage },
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
        { slug: 'payments/salon', label: 'Paid at the Salon', Content: SalonPaymentsPage },
        { slug: 'payments/refunds', label: 'Refunds', Content: RefundsPage },
      ],
    },
    {
      label: 'Salons',
      icon: Scissors,
      pages: [
        { slug: 'salons', label: 'All Salons', Content: SalonsPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('beauty') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('beauty') },
        { slug: 'salons/requests', label: 'New Join Requests', Content: SalonRequestsPage },
      ],
    },
  ],
}
