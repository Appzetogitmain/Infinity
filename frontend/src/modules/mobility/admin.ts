import {
  Activity, Car, ChartNoAxesCombined, FileText, Headset, KeyRound, LayoutDashboard, Map, Megaphone, Package, Settings, Users, Wallet,
} from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { DashboardPage, EarningsPage, FleetMapPage, HeatMapPage } from './admin/Overview'
import {
  ActiveDriversPage, DriverServicesPage, JoinRequestsPage, NegativeBalancePage, PassengersPage, RatingsPage, TaxiDriversPage, WithdrawalsPage,
} from './admin/People'
import {
  AirportsPage, AppServicesPage, BannersPage, CancelReasonsPage, CashSettingsPage, CitiesPage, FaresPage, GoodsTypesPage, InsurancePage, OutstationFaresPage, OwnPricePage, ParcelFeesPage,
  PromosPage, QuickMessagesPage, ReferralSettingsPage, RentalStoresPage, RentalVehiclesPage, RideRulesPage, SafetySettingsPage, SurgePage, TicketCategoriesPage,
  VehicleTypesPage, ZonesPage,
} from './admin/Pricing'
import { RentalQuotesPage, RentalRequestsPage, SosPage, TicketsPage } from './admin/Support'
import { AllTripsPage, CancelledTripsPage, OngoingTripsPage, OutstationTripsPage, ParcelsPage, ScheduledTripsPage } from './admin/Trips'

/* The menu of the Aodo Taxi admin. A page without `Content` has no backend yet and says so. */
export const mobilityAdmin: ModuleAdmin = {
  id: 'mobility',
  headings: [
    ['', ['Dashboard']],
    ['OPERATIONS', ['Live Operations', 'Trip Management', 'Self-drive Rental']],
    ['PEOPLE', ['Driver Management', 'Passenger Management']],
    ['PRICING', ['Pricing & Service Areas']],
    ['MONEY', ['Finance & Payments', 'Marketing & Promotions']],
    ['HELP', ['Support & Safety']],
    ['REPORTS', ['Reports & Analytics']],
    ['SYSTEM', ['Content & Communication', 'Settings & Configuration']],
  ],
  links: [{ slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage }],
  groups: [
    {
      label: 'Live Operations',
      icon: Activity,
      pages: [
        { slug: 'live/fleet', label: 'Live Fleet Map', Content: FleetMapPage },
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
      label: 'Driver Management',
      icon: Car,
      pages: [
        { slug: 'drivers', label: 'All Drivers', Content: TaxiDriversPage },
        { slug: 'drivers/requests', label: 'New Join Requests', Content: JoinRequestsPage },
        { slug: 'drivers/services', label: 'Allowed Services', Content: DriverServicesPage },
        { slug: 'drivers/active', label: 'Active Drivers', Content: ActiveDriversPage },
        { slug: 'drivers/ratings', label: 'Driver Ratings', Content: RatingsPage },
        { slug: 'drivers/documents', label: 'Required Documents Setup', columns: 'Document;Required;Has an expiry date;Status;Action', action: 'Add Document' },
        { slug: 'drivers/deletion-requests', label: 'Account Deletion Requests', columns: 'Driver;Phone;Requested;Reason;Action' },
        { slug: 'drivers/bulk-upload', label: 'Bulk Driver Upload', columns: 'File;Uploaded;Rows;Status', action: 'Upload' },
      ],
    },
    {
      label: 'Passenger Management',
      icon: Users,
      pages: [
        { slug: 'passengers', label: 'All Passengers', Content: PassengersPage },
        { slug: 'passengers/deletion-requests', label: 'Account Deletion Requests', columns: 'Passenger;Phone;Requested;Reason;Action' },
        { slug: 'passengers/bulk-upload', label: 'Bulk Passenger Upload', columns: 'File;Uploaded;Rows;Status', action: 'Upload' },
      ],
    },
    {
      label: 'Pricing & Service Areas',
      icon: Map,
      pages: [
        { slug: 'pricing/cities', label: 'Cities', Content: CitiesPage },
        { slug: 'pricing/zones', label: 'Operating Zones', Content: ZonesPage },
        { slug: 'pricing/vehicle-types', label: 'Vehicle Types', Content: VehicleTypesPage },
        { slug: 'pricing/fares', label: 'Ride Fares', Content: FaresPage },
        { slug: 'pricing/parcel-fees', label: 'Parcel Delivery Fees', Content: ParcelFeesPage },
        { slug: 'pricing/goods-types', label: 'Parcel Goods Types', Content: GoodsTypesPage },
        { slug: 'pricing/outstation', label: 'Outstation Fares', Content: OutstationFaresPage },
        { slug: 'pricing/surge', label: 'Surge Pricing', Content: SurgePage },
        { slug: 'pricing/own-price', label: 'Set Your Own Price', Content: OwnPricePage },
        { slug: 'pricing/airports', label: 'Airports & Stations', Content: AirportsPage },
        { slug: 'pricing/insurance', label: 'Ride Insurance', Content: InsurancePage },
      ],
    },
    {
      label: 'Finance & Payments',
      icon: Wallet,
      pages: [
        { slug: 'finance/earnings', label: 'Admin Earnings', Content: EarningsPage },
        { slug: 'finance/withdrawals', label: 'Driver Withdrawals', Content: WithdrawalsPage },
        { slug: 'finance/negative-balance', label: 'Negative Balance Drivers', Content: NegativeBalancePage },
        { slug: 'finance/settings', label: 'Cash & Balance Settings', Content: CashSettingsPage },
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
      label: 'Support & Safety',
      icon: Headset,
      pages: [
        { slug: 'support/sos', label: 'Live SOS Dashboard', Content: SosPage },
        { slug: 'support/tickets', label: 'Support Tickets', Content: TicketsPage },
        { slug: 'support/ticket-categories', label: 'Ticket Categories', Content: TicketCategoriesPage },
        { slug: 'support/safety', label: 'Safety Configuration', Content: SafetySettingsPage },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: ChartNoAxesCombined,
      pages: [
        { slug: 'finance/earnings', label: 'Finance Report', Content: EarningsPage },
        { slug: 'drivers', label: 'Driver Report', Content: TaxiDriversPage },
        { slug: 'passengers', label: 'Passenger Report', Content: PassengersPage },
        { slug: 'reports/duty', label: 'Driver Duty Report', columns: 'Driver;Day;Online for;Trips;Earned', action: 'Export' },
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
