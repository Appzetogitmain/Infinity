import { CalendarDays, Image, LayoutDashboard, MessageSquare, Scissors, Settings, ShoppingBag } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { BannersPage } from './admin/Banners'
import { SalesPage } from './admin/Sales'
import { SalonRequestsPage, SalonsPage } from './admin/Salons'
import { SettingsPage } from './admin/Settings'
import { DashboardPage, VisitsPage } from './admin/Visits'

/* The menu of the Beauty admin. Every page reads the module's API. */
export const beautyAdmin: ModuleAdmin = {
  id: 'beauty',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Visits', 'Packages, products, courses']],
    ['PEOPLE', ['Salons']],
    ['CUSTOMER APP', ['Banners']],
    ['HELP', ['Contact Messages']],
    ['SYSTEM', ['Settings']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage },
    { slug: 'visits', label: 'Visits', icon: CalendarDays, Content: VisitsPage },
    { slug: 'sales', label: 'Packages, products, courses', icon: ShoppingBag, Content: SalesPage },
    { slug: 'banners', label: 'Banners', icon: Image, Content: BannersPage },
    { slug: 'contact-messages', label: 'Contact Messages', icon: MessageSquare, Content: supportPage({ module: 'beauty', kind: 'enquiry', title: 'Contact Messages' }) },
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
