import {
  Banknote, BadgeCheck, BarChart3, Bell, Bike, Building2, ClipboardList, Files, HandCoins, History,
  LifeBuoy, Mail, Map as MapIcon, MessageSquare, MessageSquareWarning, PiggyBank, Siren, Trash2, Upload, Star, Headset, LayoutDashboard, MapPin, Newspaper,
  RotateCcw, ShieldCheck, Tags, UserCheck, Users, UserX, Wallet, type LucideIcon,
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
      { to: '/admin/admin-users', label: 'Admin Users & Roles', icon: ShieldCheck },
    ],
  },
  {
    heading: 'Operations',
    links: [
      { ...page('Refunds'), icon: RotateCcw },
      { to: '/admin/support-tickets', label: 'Support Tickets', icon: Headset },
      { to: '/admin/contact-messages', label: 'Contact Messages', icon: MessageSquare },
      { to: '/admin/safety', label: 'Safety & SOS', icon: Siren },
    ],
  },
  {
    heading: 'Setup',
    links: [
      { to: '/admin/categories', label: 'Modules Toggle', icon: Tags },
      { ...page('Locations'), icon: MapPin },
      { ...page('Notifications'), icon: Bell },
      { ...page('Franchise'), icon: Building2 },
    ],
  },
  // These lists are the pages in sharedPages.tsx: the address is made from the label in both.
  {
    heading: 'Content & Policies',
    links: [
      { to: '/admin/content/about-us', label: 'About Us', icon: Newspaper },
      { to: '/admin/content/terms-conditions', label: 'Terms & Conditions', icon: Newspaper },
      { to: '/admin/content/privacy-policy', label: 'Privacy Policy', icon: Newspaper },
      { to: '/admin/content/cancellation-policy', label: 'Cancellation Policy', icon: Newspaper },
      { to: '/admin/content/refund-policy', label: 'Refund Policy', icon: Newspaper },
      { to: '/admin/content/delivery-policy', label: 'Delivery Policy', icon: Newspaper },
      { to: '/admin/content/faq', label: 'FAQ', icon: Newspaper },
      { to: '/admin/content/how-it-works', label: 'How It Works', icon: Newspaper },
      { to: '/admin/content/restaurant-partner-terms', label: 'Restaurant Partner Terms', icon: Newspaper },
      { to: '/admin/content/delivery-partner-terms', label: 'Delivery Partner Terms', icon: Newspaper },
      { to: '/admin/content/commission-policy', label: 'Commission Policy', icon: Newspaper },
      { to: '/admin/content/packaging-policy', label: 'Packaging Policy', icon: Newspaper },
    ],
  },
  {
    heading: 'Settings',
    links: [
      { to: '/admin/settings/business-setup', label: 'Business Setup', icon: Building2 },
      { to: '/admin/settings/brand-contact', label: 'Brand & Contact', icon: BadgeCheck },
      { to: '/admin/settings/cancellation-rules', label: 'Cancellation Rules', icon: RotateCcw },
      { to: '/admin/settings/push-messages', label: 'Push Messages', icon: Bell },
      { to: '/admin/settings/notification-templates', label: 'Notification Templates', icon: MessageSquare },
    ],
  },
]

export const allPages = [...links, ...sections.flatMap((section) => section.links)]

/** Pages that have no backend yet. */
export const pending = allPages.filter(
  (item) => !/^\/admin\/(captains|customers|content|settings)/.test(item.to) && ![
    '/admin', '/admin/categories', '/admin/admin-users', '/admin/support-tickets', '/admin/contact-messages', '/admin/safety', '/admin/notifications', '/admin/reports-analytics',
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
