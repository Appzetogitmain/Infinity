import { Banknote, ChartNoAxesCombined, CircleHelp, CreditCard, LayoutDashboard, Megaphone, Percent, ReceiptText, Repeat, Settings, ShoppingBag, Store, Undo2, Wallet } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { ClaimsPage } from './admin/Claims'
import { DashboardPage } from './admin/Dashboard'
import { JoiningRequestsPage } from './admin/Joining'
import { JourneyHistoryPage, JourneysPage } from './admin/Journeys'
import { CouponsPage, ReviewsPage, SubscribersPage } from './admin/Marketing'
import { CaptainsPage, PayoutsPage } from './admin/Money'
import { AllOrdersPage, CancelledOrdersPage, ComingOrdersPage, DeliveredOrdersPage, LateOrdersPage, NewOrdersPage, WorkingOrdersPage } from './admin/Orders'
import { BusinessOverviewPage, FinanceOverviewPage, OrdersOverviewPage, PaymentsOverviewPage, RevenuePage } from './admin/Overviews'
import { CashPaymentsPage, PaymentsPage, RefundedPaymentsPage, TransactionsPage } from './admin/Payments'
import { BannersPage, FeeSettingsPage, OrderRulesPage } from './admin/Settings'
import { CommissionReportPage, ShopSalesPage } from './admin/ShopReports'
import { ShopCommissionsPage, ShopsPage } from './admin/Shops'

/** The pages about captains. They are in Global > Captain Management, because a captain works for every module. */
export const laundryCaptainPages = {
  assignments: JourneysPage,
  history: JourneyHistoryPage,
  orderHelp: supportPage({ module: 'laundry', kind: 'order_help', title: 'Laundry Order Help' }),
  performance: CaptainsPage,
}

/* The menu of the Laundry & Lifestyle admin (M12), under the headings of Food. Every page reads the module's API. */
export const laundryAdmin: ModuleAdmin = {
  id: 'laundry',
  headings: [
    ['', ['Dashboard']],
    ['ORDER MANAGEMENT', ['Orders', 'Complaints']],
    ['SHOP MANAGEMENT', ['Shops', 'Subscribers']],
    ['FINANCE & SETTLEMENTS', ['Shop Commissions', 'Platform Rates & Fees', 'Order Rules', 'Shop Settlements']],
    ['TRANSACTION MANAGEMENT', ['Payments Overview', 'All Payments', 'Cash Payments', 'Refunded Payments', 'Finance Overview']],
    ['PROMOTIONS MANAGEMENT', ['Marketing & Promotions']],
    ['REPORT MANAGEMENT', ['Reports & Analytics']],
  ],
  links: [
    { slug: '', label: 'Dashboard', icon: LayoutDashboard, Content: DashboardPage, bare: true },
    { slug: 'complaints', label: 'Complaints', icon: CircleHelp, Content: ClaimsPage },
    { slug: 'subscribers', label: 'Subscribers', icon: Repeat, Content: SubscribersPage },
    { slug: 'commissions', label: 'Shop Commissions', icon: Percent, Content: ShopCommissionsPage },
    { slug: 'settings', label: 'Platform Rates & Fees', icon: ReceiptText, Content: FeeSettingsPage },
    { slug: 'settings/rules', label: 'Order Rules', icon: Settings, Content: OrderRulesPage },
    { slug: 'payouts', label: 'Shop Settlements', icon: Wallet, Content: PayoutsPage },
    { slug: 'payments/overview', label: 'Payments Overview', icon: CreditCard, Content: PaymentsOverviewPage },
    { slug: 'payments/all', label: 'All Payments', icon: ReceiptText, Content: PaymentsPage },
    { slug: 'payments/cash', label: 'Cash Payments', icon: Banknote, Content: CashPaymentsPage },
    { slug: 'payments/refunded', label: 'Refunded Payments', icon: Undo2, Content: RefundedPaymentsPage },
    { slug: 'finance', label: 'Finance Overview', icon: Wallet, Content: FinanceOverviewPage },
  ],
  groups: [
    {
      label: 'Orders',
      icon: ShoppingBag,
      pages: [
        { slug: 'orders/overview', label: 'Overview', Content: OrdersOverviewPage },
        { slug: 'orders/all', label: 'All Orders', Content: AllOrdersPage },
        { slug: 'orders/new', label: 'New Orders', Content: NewOrdersPage },
        { slug: 'orders/coming', label: 'Pickup', Content: ComingOrdersPage },
        { slug: 'orders/working', label: 'In Work', Content: WorkingOrdersPage },
        { slug: 'orders/late', label: 'Late Orders', Content: LateOrdersPage },
        { slug: 'orders/delivered', label: 'Delivered Orders', Content: DeliveredOrdersPage },
        { slug: 'orders/cancelled', label: 'Cancelled Orders', Content: CancelledOrdersPage },
      ],
    },
    {
      label: 'Shops',
      icon: Store,
      pages: [
        { slug: 'shops', label: 'All Shops', Content: ShopsPage },
        { slug: 'shops/requests', label: 'Joining Requests', Content: JoiningRequestsPage },
        { slug: 'partner-documents', label: 'Papers to Ask For', Content: partnerDocumentsPage('laundry') },
        { slug: 'reviews', label: 'Ratings & Reviews', Content: ReviewsPage },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'banners', label: 'Banners & Sliders', Content: BannersPage },
        { slug: 'coupons', label: 'Coupons & Discounts', Content: CouponsPage },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: ChartNoAxesCombined,
      pages: [
        { slug: 'reports/overview', label: 'Business Overview', Content: BusinessOverviewPage },
        { slug: 'reports/shops', label: 'Shop Sales', Content: ShopSalesPage },
        { slug: 'reports/revenue', label: 'Revenue & Commission', Content: RevenuePage },
        { slug: 'reports/commissions', label: 'Commission Reports', Content: CommissionReportPage },
        { slug: 'reports/transactions', label: 'Transaction History', Content: TransactionsPage },
      ],
    },
  ],
}
