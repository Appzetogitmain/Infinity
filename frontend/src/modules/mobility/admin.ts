import {
  Activity, ChartNoAxesCombined, FileText, IndianRupee, KeyRound, LayoutDashboard, Map, Megaphone, Package, Settings, Wallet,
} from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { DashboardPage, EarningsPage, FleetMapPage, HeatMapPage } from './admin/Overview'
import { NegativeBalancePage, PassengersPage, RatingsPage, WithdrawalsPage } from './admin/People'
import {
  AirportsPage, AppServicesPage, BannersPage, CancelReasonsPage, CashSettingsPage, CitiesPage, FaresPage, GoodsTypesPage, InsurancePage, OutstationFaresPage, OwnPricePage, ParcelFeesPage,
  PromosPage, QuickMessagesPage, ReferralSettingsPage, RentalStoresPage, RentalVehiclesPage, RideRulesPage, SafetySettingsPage, SurgePage, TicketCategoriesPage,
  VehicleTypesPage, ZonesPage, RiderCommissionPage,
} from './admin/Pricing'
import { RentalQuotesPage, RentalRequestsPage, SosPage, TicketsPage } from './admin/Support'
import { AllTripsPage, CancelledTripsPage, OngoingTripsPage, OutstationTripsPage, ParcelsPage, ScheduledTripsPage } from './admin/Trips'

/** The ride pages about captains. They are in Global > Captain Management, not in the Taxi menu. */
export const mobilityCaptainPages = {
  fleetMap: FleetMapPage,
  ratings: RatingsPage,
  owing: NegativeBalancePage,
  cashSettings: CashSettingsPage,
  withdrawals: WithdrawalsPage,
  commission: RiderCommissionPage,
}

/** On Global > Settings > Cancellation Rules. */
export { RideCancellation } from './admin/Pricing'

/* The menu of the Aodo Taxi admin. A page without `Content` has no backend yet and says so. */
/** The pages about customers who ride. They are in Global > Customers. */
export const mobilityCustomerPages = { balances: PassengersPage }

/** Shown in Global: emergencies under Safety & SOS, the ride tickets and their topics under Support Tickets. */
export const mobilitySupportPages = { sos: SosPage, safety: SafetySettingsPage, tickets: TicketsPage, topics: TicketCategoriesPage }

export const mobilityAdmin: ModuleAdmin = {
  id: 'mobility',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Live Operations', 'Trip Management', 'Self-drive Rental']],
    ['PRICING', ['Pricing & Service Areas']],
    ['RIDER FEE MANAGEMENT', ['Rider Fee Management']],
    ['MONEY', ['Finance & Payments', 'Marketing & Promotions']],
    ['REPORTS', ['Reports & Analytics']],
    ['SYSTEM', ['Content & Communication', 'Settings & Configuration']],
  ],
  links: [{ slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage }],
  groups: [
    {
      label: 'Live Operations',
      icon: Activity,
      pages: [
        { slug: 'live/heat-map', label: 'Demand Heat Map', Content: HeatMapPage },
      ],
    },
    {
      label: 'Trip Management',
      icon: Package,
      pages: [
        { slug: 'trips', label: 'All Trips', Content: AllTripsPage },
        { slug: 'trips/ongoing', label: 'Ongoing Trips', Content: OngoingTripsPage },
        { slug: 'trips/scheduled', label: 'Booked for Later', Content: ScheduledTripsPage },
        { slug: 'trips/parcels', label: 'Parcel Deliveries', Content: ParcelsPage },
        { slug: 'trips/outstation', label: 'Outstation Trips', Content: OutstationTripsPage },
        { slug: 'trips/cancelled', label: 'Cancelled Trips', Content: CancelledTripsPage },
      ],
    },
    {
      label: 'Self-drive Rental',
      icon: KeyRound,
      pages: [
        { slug: 'rental/requests', label: 'Rental Requests', Content: RentalRequestsPage },
        { slug: 'rental/vehicles', label: 'Vehicles & Packages', Content: RentalVehiclesPage },
        { slug: 'rental/stores', label: 'Service Stores', Content: RentalStoresPage },
        { slug: 'rental/quotes', label: 'Rental Quotes', Content: RentalQuotesPage },
      ],
    },
    {
      label: 'Pricing & Service Areas',
      icon: Map,
      pages: [
        { slug: 'pricing/cities', label: 'Cities', Content: CitiesPage },
        { slug: 'pricing/zones', label: 'Operating Zones', Content: ZonesPage },
        { slug: 'pricing/vehicle-types', label: 'Vehicle Types', Content: VehicleTypesPage },
        { slug: 'pricing/goods-types', label: 'Parcel Goods Types', Content: GoodsTypesPage },
        { slug: 'pricing/surge', label: 'Surge Pricing', Content: SurgePage },
        { slug: 'pricing/own-price', label: 'Set Your Own Price', Content: OwnPricePage },
        { slug: 'pricing/airports', label: 'Airports & Stations', Content: AirportsPage },
        { slug: 'pricing/insurance', label: 'Ride Insurance', Content: InsurancePage },
      ],
    },
    {
      label: 'Rider Fee Management',
      icon: IndianRupee,
      listed: true,
      pages: [
        { slug: 'pricing/fares', label: 'User Side: Ride Fares', Content: FaresPage },
        { slug: 'pricing/parcel-fees', label: 'User Side: Parcel Fees', Content: ParcelFeesPage },
        { slug: 'pricing/outstation', label: 'User Side: Outstation', Content: OutstationFaresPage },
      ],
    },
    {
      label: 'Finance & Payments',
      icon: Wallet,
      pages: [
        { slug: 'finance/earnings', label: 'Admin Earnings', Content: EarningsPage },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'marketing/promo-codes', label: 'Promo Codes', Content: PromosPage },
        { slug: 'marketing/banners', label: 'App Banners', Content: BannersPage },
        { slug: 'marketing/referral', label: 'Referral Settings', Content: ReferralSettingsPage },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: ChartNoAxesCombined,
      pages: [
        { slug: 'finance/earnings', label: 'Finance Report', Content: EarningsPage },
      ],
    },
    {
      label: 'Content & Communication',
      icon: FileText,
      pages: [
        { slug: 'content/quick-messages', label: 'Quick Messages', Content: QuickMessagesPage },
        { slug: 'content/push', label: 'Push Notifications', fields: 'Title;Message*;Send to', action: 'Send' },
        { slug: 'content/legal', label: 'Legal & Policy Pages', fields: 'Terms*;Privacy policy*', action: 'Save' },
      ],
    },
    {
      label: 'Settings & Configuration',
      icon: Settings,
      pages: [
        { slug: 'settings/rides', label: 'Ride Rules', Content: RideRulesPage },
        { slug: 'settings/services', label: 'Services in the App', Content: AppServicesPage },
        { slug: 'settings/cancel-reasons', label: 'Cancel Reasons', Content: CancelReasonsPage },
      ],
    },
  ],
}
