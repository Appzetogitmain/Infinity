import { Bike, CircleHelp, ClipboardList, IndianRupee, LayoutDashboard, Repeat, Settings, Star, Store, TicketPercent, Wallet } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { ClaimsPage } from './admin/Claims'
import { DashboardPage } from './admin/Dashboard'
import { JourneysPage } from './admin/Journeys'
import { CouponsPage, ReviewsPage, SubscribersPage } from './admin/Marketing'
import { CaptainsPage, PayoutsPage } from './admin/Money'
import { OrdersPage } from './admin/Orders'
import { SettingsPage } from './admin/Settings'
import { ShopRequestsPage, ShopsPage } from './admin/Shops'

/* The menu of the Laundry & Lifestyle admin (M12). Every page reads the module's API. */
export const laundryAdmin: ModuleAdmin = {
  id: 'laundry',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Orders', 'Journeys', 'Complaints']],
    ['BUSINESS', ['Shops', 'Subscribers']],
    ['FINANCE', ['Payouts', 'Captain Earnings']],
    ['MARKETING', ['Coupons', 'Reviews']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'orders', label: 'Orders', icon: ClipboardList, Content: OrdersPage },
    { slug: 'journeys', label: 'Journeys', icon: Bike, Content: JourneysPage },
    { slug: 'complaints', label: 'Complaints', icon: CircleHelp, Content: ClaimsPage },
    { slug: 'subscribers', label: 'Subscribers', icon: Repeat, Content: SubscribersPage },
    { slug: 'payouts', label: 'Payouts', icon: Wallet, Content: PayoutsPage },
    { slug: 'captains', label: 'Captain Earnings', icon: IndianRupee, Content: CaptainsPage },
    { slug: 'coupons', label: 'Coupons', icon: TicketPercent, Content: CouponsPage },
    { slug: 'reviews', label: 'Reviews', icon: Star, Content: ReviewsPage },
    { slug: 'settings', label: 'Settings', icon: Settings, Content: SettingsPage },
  ],
  groups: [
    {
      label: 'Shops',
      icon: Store,
      pages: [
        { slug: 'shops', label: 'All Shops', Content: ShopsPage },
        { slug: 'shops/requests', label: 'Join Requests', Content: ShopRequestsPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('laundry') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('laundry') },
      ],
    },
  ],
}
