import { CalendarCheck, HandHeart, IndianRupee, LayoutDashboard, Settings, ShoppingBag, Stethoscope } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { AdoptionPage } from './admin/Adoption'
import { IncidentsPage, ReviewsPage } from './admin/Care'
import { DashboardPage } from './admin/Dashboard'
import { InsurancePage } from './admin/Insurance'
import { LivestockPage } from './admin/Livestock'
import { PayoutsPage, SettingsPage } from './admin/Money'
import { BookingsPage, WalksPage } from './admin/Orders'
import { PacksPage } from './admin/Packs'
import { ApprovalsPage, PartnersPage } from './admin/Partners'
import { PhotographyPage } from './admin/Photography'
import { ShopOrdersPage } from './admin/ShopOrders'
import { ShopProductsPage } from './admin/ShopProducts'
import { SittingPage } from './admin/Sitting'
import { MissingUpdatesPage, StaysPage } from './admin/Stays'
import { TrainingPage } from './admin/Training'
import { TransportPage } from './admin/Transport'

export const petCareAdmin: ModuleAdmin = {
  id: 'pet-care',
  links: [{ slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage }],
  groups: [
    {
      label: 'Bookings, Walks & Stays',
      icon: CalendarCheck,
      pages: [
        { slug: 'bookings', label: 'Vet, Grooming & Training', Content: BookingsPage },
        { slug: 'walks', label: 'Dog Walks', Content: WalksPage },
        { slug: 'stays', label: 'Boarding & Daycare', Content: StaysPage },
        { slug: 'missing-updates', label: 'Missing Updates', Content: MissingUpdatesPage },
        { slug: 'packs', label: 'Packs', Content: PacksPage },
        { slug: 'sitting', label: 'Pet Sitting', Content: SittingPage },
        { slug: 'training', label: 'Training Plans', Content: TrainingPage },
        { slug: 'transport', label: 'Pet Transport', Content: TransportPage },
        { slug: 'photography', label: 'Photo Sessions', Content: PhotographyPage },
        { slug: 'livestock', label: 'Farm Visits', Content: LivestockPage },
        { slug: 'incidents', label: 'Incident Desk', Content: IncidentsPage },
        { slug: 'reviews', label: 'Reviews', Content: ReviewsPage },
      ],
    },
    {
      label: 'Shop',
      icon: ShoppingBag,
      pages: [
        { slug: 'shop-orders', label: 'Orders & Safety', Content: ShopOrdersPage },
        { slug: 'shop-products', label: 'Products', Content: ShopProductsPage },
      ],
    },
    {
      label: 'Adoption & Insurance',
      icon: HandHeart,
      pages: [
        { slug: 'adoption', label: 'Adoption', Content: AdoptionPage },
        { slug: 'insurance', label: 'Insurance', Content: InsurancePage },
      ],
    },
    {
      label: 'Partners',
      icon: Stethoscope,
      pages: [
        { slug: 'partners', label: 'All Partners', Content: PartnersPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('pet-care') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('pet-care') },
        { slug: 'partners/joining-request', label: 'Partner Approvals', Content: ApprovalsPage },
      ],
    },
    {
      label: 'Money & Settings',
      icon: IndianRupee,
      pages: [
        { slug: 'payouts', label: 'Partner Payments', Content: PayoutsPage },
        { slug: 'settings', label: 'Prices & Rules', Content: SettingsPage },
      ],
    },
    {
      label: 'Support',
      icon: Settings,
      pages: [
        { slug: 'support-tickets', label: 'Support Tickets', Content: supportPage({ module: 'pet-care', kind: 'ticket', title: 'Support Tickets' }) },
        // Partners who applied before this module was built are in here too.
        { slug: 'contact-messages', label: 'Contact Messages', Content: supportPage({ module: 'pet-care', kind: 'enquiry', title: 'Contact Messages' }) },
      ],
    },
  ],
}
