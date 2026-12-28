import {
  BadgeCheck, Banknote, BarChart3, Bell, Bike, Building2, ClipboardList, CreditCard, Files, FileText, HandCoins, History,
  LifeBuoy, Map as MapIcon, Star, Headset, LayoutDashboard, MapPin, Newspaper,
  Percent, RotateCcw, Settings, ShieldCheck, Tags, Ticket, UserCheck, Users, UserX, Wallet, type LucideIcon,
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

/**
 * Pages of the whole platform (client scope, section 8), under the headings of the sidebar. Only what every
 * module shares is here: partners and orders belong to one module and are in its menu.
 */
export const sections: { heading: string; links: AdminLink[] }[] = [
  {
    heading: 'Customers',
    links: [
      { to: '/admin/customers', label: 'All Customers', icon: Users },
      { to: '/admin/customers/blocked', label: 'Blocked Customers', icon: UserX },
    ],
  },
  {
    heading: 'Captain Management',
    links: [
      { to: '/admin/captains', label: 'All Captains', icon: Bike },
      { to: '/admin/captains/requests', label: 'Joining Requests', icon: UserCheck },
      { to: '/admin/captains/documents', label: 'Captain Documents', icon: Files },
      { to: '/admin/captains/live-map', label: 'Live Map', icon: MapIcon },
      { to: '/admin/captains/assignments', label: 'Order Assignments', icon: ClipboardList },
      { to: '/admin/captains/history', label: 'Delivery History', icon: History },
      { to: '/admin/captains/order-help', label: 'Order Help', icon: LifeBuoy },
      { to: '/admin/captains/performance', label: 'Performance & Ratings', icon: Star },
      { to: '/admin/captains/cash-collection', label: 'Cash Collection', icon: Banknote },
      { to: '/admin/captains/settlements', label: 'Captain Payouts', icon: HandCoins },
    ],
  },
  {
    heading: 'Partners & Staff',
    links: [
      { ...page('Partner Documents'), icon: FileText },
      { ...page('Roles'), icon: ShieldCheck },
    ],
  },
  {
    heading: 'Operations',
    links: [
      { ...page('Refunds'), icon: RotateCcw },
      { ...page('Support'), icon: Headset },
    ],
  },
  {
    heading: 'Money',
    links: [
      { ...page('Commission'), icon: Percent },
      { ...page('Payments'), icon: CreditCard },
      { ...page('Settlements'), icon: Wallet },
      { ...page('Coupons'), icon: Ticket },
      { ...page('Memberships'), icon: BadgeCheck },
    ],
  },
  {
    heading: 'Setup',
    links: [
      { ...page('Categories'), icon: Tags },
      { ...page('Locations'), icon: MapPin },
      { ...page('Content'), icon: Newspaper },
      { ...page('Notifications'), icon: Bell },
      { ...page('Franchise'), icon: Building2 },
      { ...page('Settings'), icon: Settings },
    ],
  },
]

export const allPages = [...links, ...sections.flatMap((section) => section.links)]

/** Pages that have no backend yet. */
export const pending = allPages.filter(
  (item) => !item.to.startsWith('/admin/captains') && ![
    '/admin', '/admin/categories', '/admin/partner-documents',
    '/admin/customers', '/admin/customers/blocked',
  ].includes(item.to)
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
