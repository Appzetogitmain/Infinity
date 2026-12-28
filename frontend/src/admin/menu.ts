import {
  BadgeCheck, Banknote, BarChart3, Bell, Bike, Building2, ClipboardList, CreditCard, Files, HandCoins, History,
  LifeBuoy, Mail, Map as MapIcon, MessageSquareWarning, PiggyBank, Trash2, Upload, Star, Headset, LayoutDashboard, MapPin, Newspaper,
  Percent, RotateCcw, Settings, ShieldCheck, Tags, Ticket, UserCheck, Users, UserX, Wallet, type LucideIcon,
} from 'lucide-react'

export type AdminLink = { to: string; label: string; icon: LucideIcon }
/** A button that opens a list. `listed`: no button, its pages always show under its name. */
export type AdminGroup = { label: string; icon: LucideIcon; items: { to: string; label: string }[]; listed?: boolean }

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
      { to: '/admin/customers/complaints', label: 'Customer Complaints', icon: MessageSquareWarning },
      { to: '/admin/customers/ride-balances', label: 'Ride Balances', icon: Wallet },
      { to: '/admin/customers/subscribers', label: 'Subscribed Users', icon: Mail },
      { to: '/admin/customers/support-deposits', label: 'Support Deposits', icon: PiggyBank },
      { to: '/admin/customers/deletion-requests', label: 'Deletion Requests', icon: Trash2 },
      { to: '/admin/customers/bulk-upload', label: 'Bulk Upload', icon: Upload },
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
    heading: 'Staff',
    links: [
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
  (item) => !/^\/admin\/(captains|customers)/.test(item.to) && ![
    '/admin', '/admin/categories',
  ].includes(item.to)
)

/** Colour of each module's box in the sidebar. */
export const moduleColours: Record<string, string> = {
  mobility: 'border-yellow-400 bg-yellow-400 text-black hover:border-yellow-300 hover:bg-yellow-300',
  food: 'border-orange-600 bg-orange-600 text-white hover:border-orange-500 hover:bg-orange-500',
  grocery: 'border-green-600 bg-green-600 text-white hover:border-green-500 hover:bg-green-500',
  'home-services': 'border-blue-600 bg-blue-600 text-white hover:border-blue-500 hover:bg-blue-500',
  repairs: 'border-slate-600 bg-slate-600 text-white hover:border-slate-500 hover:bg-slate-500',
  healthcare: 'border-teal-600 bg-teal-600 text-white hover:border-teal-500 hover:bg-teal-500',
  fitness: 'border-violet-600 bg-violet-600 text-white hover:border-violet-500 hover:bg-violet-500',
  'pet-care': 'border-amber-700 bg-amber-700 text-white hover:border-amber-600 hover:bg-amber-600',
  warehousing: 'border-cyan-700 bg-cyan-700 text-white hover:border-cyan-600 hover:bg-cyan-600',
  b2b: 'border-indigo-600 bg-indigo-600 text-white hover:border-indigo-500 hover:bg-indigo-500',
  beauty: 'border-pink-600 bg-pink-600 text-white hover:border-pink-500 hover:bg-pink-500',
  laundry: 'border-sky-600 bg-sky-600 text-white hover:border-sky-500 hover:bg-sky-500',
}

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
