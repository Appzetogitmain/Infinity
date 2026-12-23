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
    items: ['Users', 'Vendors', 'Service Providers', 'Drivers', 'Roles'].map(page),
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
  (item) => item.to !== '/admin' && item.to !== '/admin/categories'
)

/** Tab label and colour of each module in the sidebar switcher. */
export const moduleTabs: Record<string, { short: string; color: string }> = {
  mobility: { short: 'Rides', color: 'bg-red-500' },
  food: { short: 'Food', color: 'bg-orange-500' },
  grocery: { short: 'Grocery', color: 'bg-green-500' },
  'home-services': { short: 'Home', color: 'bg-violet-500' },
  repairs: { short: 'Repairs', color: 'bg-amber-600' },
  healthcare: { short: 'Health', color: 'bg-sky-500' },
  fitness: { short: 'Fitness', color: 'bg-lime-600' },
  'pet-care': { short: 'Pets', color: 'bg-pink-500' },
  warehousing: { short: 'Storage', color: 'bg-stone-500' },
  b2b: { short: 'B2B', color: 'bg-indigo-500' },
  beauty: { short: 'Beauty', color: 'bg-fuchsia-500' },
  laundry: { short: 'Laundry', color: 'bg-cyan-600' },
}
