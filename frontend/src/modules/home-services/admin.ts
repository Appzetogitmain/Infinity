import {
  Banknote, Bell, CalendarCheck, CalendarPlus, ChartNoAxesCombined, FileText, Flame, Gift, GraduationCap, House, Image, LayoutDashboard, LifeBuoy, Map as MapIcon, MapPinned, Medal, Settings, Siren, Star, Tags, Ticket, UserCog, Users, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { HeatmapPage, LivePage, ZonesPage } from './admin/Area'
import { BookingsPage, DashboardPage } from './admin/Bookings'
import { BoxesPage } from './admin/Boxes'
import { CategoriesPage, GroupsPage, ServicesPage } from './admin/Catalog'
import { contentPage, WithdrawalsPage } from './admin/Content'
import { AlertsPage, CreateBookingPage, NoticesPage, ReassignPage } from './admin/Office'
import { BannersPage, CouponsPage, ProfessionalsPage, ReviewsPage, SettingsPage } from './admin/Others'
import { packsPage, PlansPage, VouchersPage } from './admin/Plans'
import { CustomersPage, PaymentsPage, ReferralsPage, ReportsPage } from './admin/Reports'
import { LeaderboardPage, LeavesPage, LevelsPage, TrainingPage, WorkersPage } from './admin/Team'

const page = (slug: string, label: string, Content: ModulePageSpec['Content']): ModulePageSpec => ({ slug, label, Content })

/** The headings and their order are those of the Doormeets admin, without what the whole of Infinity manages. */
export const homeServicesAdmin: ModuleAdmin = {
  id: 'home-services',
  headings: [
    ['', ['Dashboard']],
    ['BOOKING MANAGEMENT', ['Bookings', 'Create Booking', 'Live Tracking', 'Reassignments', 'SOS Alerts']],
    ['USER MANAGEMENT', ['Customers', 'Referrals']],
    ['ZONE MANAGEMENT', ['Zones', 'Coverage Heatmap']],
    ['VENDOR MANAGEMENT', ['Professionals', 'Leaderboard', 'Training']],
    ['FINANCIAL MANAGEMENT', ['Payments', 'Withdrawals', 'Credits & Subscriptions']],
    ['CATALOG MANAGEMENT', ['Services']],
    ['BUSINESS & PROMOTIONS', ['Banners', 'Coupons', 'Gift Vouchers', 'Plans', 'Notifications']],
    ['SUPPORT & REVIEWS', ['Reviews', 'Support']],
    ['SITE CONTENT', ['App Pages']],
    ['SYSTEM MANAGEMENT', ['Reports', 'Settings']],
  ],
  links: [
    { ...page('', 'Dashboard', DashboardPage), icon: LayoutDashboard },
    { ...page('bookings', 'Bookings', BookingsPage), icon: CalendarCheck },
    { ...page('create-booking', 'Create Booking', CreateBookingPage), icon: CalendarPlus },
    { ...page('live', 'Live Tracking', LivePage), icon: MapPinned },
    { ...page('reassign', 'Reassignments', ReassignPage), icon: UserCog },
    { ...page('sos', 'SOS Alerts', AlertsPage), icon: Siren },
    { ...page('customers', 'Customers', CustomersPage), icon: Users },
    { ...page('referrals', 'Referrals', ReferralsPage), icon: Gift },
    { ...page('zones', 'Zones', ZonesPage), icon: MapIcon },
    { ...page('heatmap', 'Coverage Heatmap', HeatmapPage), icon: Flame },
    { ...page('leaderboard', 'Leaderboard', LeaderboardPage), icon: Medal },
    { ...page('training', 'Training', TrainingPage), icon: GraduationCap },
    { ...page('payments', 'Payments', PaymentsPage), icon: Wallet },
    { ...page('withdrawals', 'Withdrawals', WithdrawalsPage), icon: Banknote },
    { ...page('banners', 'Banners', BannersPage), icon: Image },
    { ...page('coupons', 'Coupons', CouponsPage), icon: Ticket },
    { ...page('vouchers', 'Gift Vouchers', VouchersPage), icon: Gift },
    { ...page('plans', 'Plans', PlansPage), icon: Star },
    { ...page('notifications', 'Notifications', NoticesPage), icon: Bell },
    { ...page('reviews', 'Reviews', ReviewsPage), icon: Star },
    { ...page('reports', 'Reports', ReportsPage), icon: ChartNoAxesCombined },
  ],
  groups: [
    {
      label: 'Professionals',
      icon: Users,
      pages: [
        page('professionals', 'All Professionals', ProfessionalsPage), page('partner-signups', 'Sign-ups', partnerSignupsPage('home-services')), page('partner-documents', 'Documents', partnerDocumentsPage('home-services')),
        page('workers', 'Workers', WorkersPage), page('offline-requests', 'Offline Requests', LeavesPage), page('levels', 'Level Settings', LevelsPage),
      ],
    },
    { label: 'Credits & Subscriptions', icon: Tags, pages: [page('credit-packages', 'Credit Packages', packsPage('credits')), page('subscriptions', 'Subscriptions', packsPage('subscription'))] },
    { label: 'Services', icon: House, pages: [page('category-boxes', 'Category Boxes', BoxesPage), page('categories', 'Categories', CategoriesPage), page('sub-categories', 'Sub-categories', GroupsPage), page('services', 'All Services', ServicesPage)] },
    {
      label: 'Support',
      icon: LifeBuoy,
      pages: [
        page('support', 'Support Tickets', supportPage({ module: 'home-services', kind: 'ticket', title: 'Support Tickets' })),
        page('contact-messages', 'Contact Messages', supportPage({ module: 'home-services', kind: 'enquiry', title: 'Home Service: Contact Messages' })),
      ],
    },
    {
      label: 'App Pages',
      icon: FileText,
      pages: [
        page('home-page', 'Home Page', contentPage('home', 'The sections of the first page: their order, texts, pictures and what a tap opens.')),
        page('interior-page', 'Interior Page', contentPage('interior', 'The interior page and its categories, with their ideas, products and prices in rupees.')),
        page('help-page', 'Help Categories', contentPage('help', 'The questions and answers of the Help Center.', { categories: [] })),
        page('about-page', 'About Page', contentPage('about', 'Only write figures that are true, such as the number of customers.')),
        page('cancellation-page', 'Cancellation Policy', contentPage('cancellation', 'Infinity takes no cancellation fee by itself, so the text should not promise one.')),
        page('privacy-page', 'Privacy & Data', contentPage('privacy', 'Each line becomes a paragraph. Empty shows a short standard text.', { text: '' })),
        page('terms-page', 'Terms & Conditions', contentPage('terms', 'Each line becomes a paragraph. Empty shows a short standard text.', { text: '' })),
      ],
    },
    { label: 'Settings', icon: Settings, pages: [page('settings', 'General Settings', SettingsPage), page('level-settings', 'Levels, Credits & Training', LevelsPage)] },
  ],
}
