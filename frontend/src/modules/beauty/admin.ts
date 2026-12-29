import { CalendarDays, Image, LayoutDashboard, Package, Scissors, Settings, ShoppingBag } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { BannersPage } from './admin/Banners'
import { ItemsPage } from './admin/Items'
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
    ['OPERATIONS', ['Visits', 'Packages, products, courses', 'Items on sale']],
    ['PEOPLE', ['Salons']],
    ['CUSTOMER APP', ['Banners']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'visits', label: 'Visits', icon: CalendarDays, Content: VisitsPage },
    { slug: 'sales', label: 'Packages, products, courses', icon: ShoppingBag, Content: SalesPage },
    { slug: 'items', label: 'Items on sale', icon: Package, Content: ItemsPage },
    { slug: 'banners', label: 'Banners', icon: Image, Content: BannersPage },
    { slug: 'settings', label: 'Settings', icon: Settings, Content: SettingsPage },
  ],
  groups: [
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
