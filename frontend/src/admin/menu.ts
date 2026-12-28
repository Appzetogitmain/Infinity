import {
  BarChart3, Briefcase, LayoutDashboard, Settings, Users, Wallet, type LucideIcon,
} from 'lucide-react'

export type AdminLink = { to: string; label: string; icon: LucideIcon }
export type AdminGroup = { label: string; icon: LucideIcon; items: { to: string; label: string }[] }

const page = (label: string) => ({
  to: `/admin/${label.toLowerCase().replace(/[^a-z]+/g, '-')}`,
  label,
})

export const links: AdminLink[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { ...page('Reports & Analytics'), icon: BarChart3 },
]

/** Pages of the Master Admin Panel (client scope, section 8). */
export const groups: AdminGroup[] = [
  {
    label: 'People',
    icon: Users,
    items: ['Users', 'Partner Applications', 'Vendors', 'Service Providers', 'Drivers', 'Roles'].map(page),
  },
  {
    label: 'Operations',
    icon: Briefcase,
    items: ['Orders', 'RFQ', 'Delivery', 'Refunds', 'Support'].map(page),
  },
  {
    label: 'Money',
    icon: Wallet,
    items: ['Commission', 'Payments', 'Settlements', 'Coupons', 'Memberships'].map(page),
  },
  {
    label: 'Setup',
    icon: Settings,
    items: ['Categories', 'Locations', 'Content', 'Notifications', 'Franchise', 'Settings'].map(
      page
    ),
  },
]

export const allPages = [
  ...links,
  ...groups.flatMap((group) => group.items),
]

/** Pages that have no backend yet. */
export const pending = allPages.filter(
  (item) => !['/admin', '/admin/categories', '/admin/partner-applications', '/admin/vendors'].includes(item.to)
)

/** Short name of each module, for the header dropdown and the sidebar title. */
export const moduleNames: Record<string, string> = {
  mobility: 'Rides',
  food: 'Food',
  grocery: 'Grocery',
  'home-services': 'Home',
  repairs: 'Repairs',
  healthcare: 'Health',
  fitness: 'Fitness',
  'pet-care': 'Pets',
  warehousing: 'Storage',
  b2b: 'B2B',
  beauty: 'Beauty',
  laundry: 'Laundry',
}
