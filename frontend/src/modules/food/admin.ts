import type { ComponentType } from 'react'
import { Bike, IndianRupee,
  Activity, ChartNoAxesCombined, CreditCard, LayoutDashboard, Map,
  Megaphone, ShoppingBag, Store, Utensils, UtensilsCrossed, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { BannersPage } from './admin/Banners'
import { BrandsPage } from './admin/Brands'
import { BrandPage, BusinessSetupPage, textPages } from './admin/Content'
import { BulkNoRiderPage, BulkOrdersPage, BulkWaitingPage } from './admin/BulkOrders'
import { CashbackPage } from './admin/Cashback'
import { CategoriesPage } from './admin/Categories'
import { CouponsPage } from './admin/Coupons'
import { DiningBookPage, DiningListPage, DiningReviewsPage } from './admin/Dining'
import { DocumentReviewsPage, PartnerDocumentsPage, SignUpDocumentsPage } from './admin/Documents'
import { LiveMapPage } from './admin/LiveMap'
import { LiveOperationsPage } from './admin/LiveOperations'
import { DeliveryZonesPage } from './admin/Zones'
import { DriversPage, DriverRequestsPage } from './admin/Drivers'
import { AddonsPage, CombosPage, FoodApprovalsPage, ItemsPage, StockPage, Store99Page, VariantsPage } from './admin/Menu'
import { ExpensesPage, OrderReportPage, TransactionHistoryPage } from './admin/OrderReports'
import { AllOrdersPage, AssignmentsPage, DeliveredOrdersPage, DeliveryHistoryPage, PendingOrdersPage } from './admin/Orders'
import { OfflinePaymentsPage, PaymentGatewayPage, PaymentsPage, RefundedPaymentsPage } from './admin/Payments'
import { CashCollectionPage, CashReconciliationPage, DriverSettlementsPage, RestaurantSettlementsPage } from './admin/Payouts'
import {
  BusinessOverviewPage, CommissionReportPage, CustomerReportPage, DeliveryReportPage, FinanceOverviewPage,
  PaymentsOverviewPage, RestaurantSalesPage, RevenuePage, TaxPage,
} from './admin/Reports'
import { NotificationChannelsPage, PushMessagesPage } from './admin/MessageSettings'
import { NotificationsPage } from './admin/Notifications'
import { PerformancePage } from './admin/Performance'
import { ReferralPage } from './admin/Referral'
import { CommissionPage, RestaurantRequestsPage, RestaurantsPage } from './admin/Restaurants'
import { ReviewsPage } from './admin/Reviews'
import { CancellationPage, DeliveryCommissionPage, FeeSettingsPage, UserDeliveryFeePage } from './admin/Settings'
import { DashboardPage, OrdersOverviewPage } from './admin/Summary'
import { WithdrawalRequestsPage } from './admin/Withdrawals'

/* Pages, columns and fields copied from the Aodo Food admin. A page with `Content` is connected to the API. */
const orders = (slug: string, label: string, Content?: ModulePageSpec['Content']): ModulePageSpec => ({
  slug,
  label,
  columns: 'SI;Order ID;Order Date;Order OTP;Customer;Restaurant;Food Items;Total Amount;Payment Type;Payment Status;Order Status;Actions',
  action: 'Export',
  Content,
})
const connected = (slug: string, label: string, Content: ModulePageSpec['Content']): ModulePageSpec => ({ slug, label, Content })

/** The pages about captains. They are in Global > Captains, because a captain works for every module. */
export const foodCaptainPages = {
  all: DriversPage,
  requests: DriverRequestsPage,
  documents: PartnerDocumentsPage,
  documentTypes: SignUpDocumentsPage,
  liveMap: LiveMapPage,
  assignments: AssignmentsPage,
  orderHelp: supportPage({ module: 'food', kind: 'order_help', title: 'Order Help Requests' }),
  history: DeliveryHistoryPage,
  performance: PerformancePage,
  cash: CashCollectionPage,
  settlements: DriverSettlementsPage,
}

/** The pages about customers. They are in Global > Customers, because one account orders from every module. */
export const foodCustomerPages = {
  complaints: supportPage({ module: 'food', kind: 'complaint', title: 'Customer Complaints' }),
}

/** Shown in Global > Notifications: one message can go to everyone in the app. */
export const foodNotificationsPage = NotificationsPage

/** Shown in Global > Content and Global > Settings. Each entry is one tab: its name and its page. */
export const foodContentPages: [label: string, Content: ComponentType][] = [
  ['About Us', textPages['about-us']],
  ['Terms & Conditions', textPages['terms-and-conditions']],
  ['Privacy Policy', textPages['privacy-policy']],
  ['Cancellation Policy', textPages['cancellation-policy']],
  ['Refund Policy', textPages['refund-policy']],
  ['Delivery Policy', textPages['delivery-policy']],
  ['FAQ', textPages['faq']],
  ['How It Works', textPages['how-it-works']],
  ['Restaurant Partner Terms', textPages['restaurant-partner-terms']],
  ['Delivery Partner Terms', textPages['delivery-partner-terms']],
  ['Commission Policy', textPages['commission-policy']],
  ['Packaging Policy', textPages['packaging-policy']],
]
export const foodSettingsPages: [label: string, Content: ComponentType][] = [
  ['Business Setup', BusinessSetupPage],
  ['Brand & Contact', BrandPage],
  ['Cancellation Rules', CancellationPage],
  ['Push Messages', PushMessagesPage],
  ['Notification Templates', NotificationChannelsPage],
]

export const foodAdmin: ModuleAdmin = {
  id: 'food',
  headings: [
    ['', ['Dashboard', 'Live Operations']],
    ['ORDER MANAGEMENT', ['Orders']],
    ['FOOD MANAGEMENT', ['Menu & Food']],
    ['DINING MANAGEMENT', ['Dining']],
    ['RESTAURANT MANAGEMENT', ['Restaurants', 'Zones & Pricing']],
    ['DELIVERY FEE MANAGEMENT', ['User Side', 'Delivery Men']],
    ['TRANSACTION MANAGEMENT', ['Payments', 'Finance & Settlements']],
    ['PROMOTIONS MANAGEMENT', ['Marketing & Promotions']],
    ['REPORT MANAGEMENT', ['Reports & Analytics']],
  ],
  links: [
    {
      slug: '',
      label: 'Dashboard',
      icon: LayoutDashboard,
      Content: DashboardPage,
      cards: 'Gross revenue;Commission earned;Delivery fee;Platform fee;GST;Platform total;All orders;Pending orders;Completed orders;Total restaurants;Restaurant requests;Total delivery partners;Partner requests;Total foods;Total add-ons;Total customers',
    },
    { slug: 'status-monitor', label: 'Live Operations', icon: Activity, Content: LiveOperationsPage },
    { slug: 'delivery-fee/user', label: 'User Side', icon: IndianRupee, Content: UserDeliveryFeePage },
    { slug: 'delivery-fee/delivery-men', label: 'Delivery Men', icon: Bike, Content: DeliveryCommissionPage },
  ],
  groups: [
    {
      label: 'Orders',
      icon: ShoppingBag,
      pages: [
        { slug: 'orders/overview', label: 'Overview', Content: OrdersOverviewPage },
        orders('orders/all', 'All Orders', AllOrdersPage),
        orders('orders/pending', 'Pending Orders', PendingOrdersPage),
        orders('orders/delivered', 'Delivered Orders', DeliveredOrdersPage),
        orders('orders/bulk', 'Bulk Orders', BulkOrdersPage),
        orders('orders/bulk-waiting', 'Bulk: Waiting for Store', BulkWaitingPage),
        orders('orders/bulk-no-rider', 'Bulk: No Rider Found', BulkNoRiderPage),
      ],
    },
    {
      label: 'Restaurants',
      icon: Store,
      pages: [
        { slug: 'restaurants', label: 'All Restaurants', Content: RestaurantsPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('restaurant') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('restaurant') },
        { slug: 'restaurants/joining-request', label: 'Joining Requests', Content: RestaurantRequestsPage },
        { slug: 'restaurants/document-reviews', label: 'Document Reviews', Content: DocumentReviewsPage },
        { slug: 'restaurants/sign-up-documents', label: 'Sign-up Documents', Content: SignUpDocumentsPage },
        { slug: 'restaurants/commission', label: 'Commission Rates', Content: CommissionPage },
        { slug: 'support/reviews', label: 'Ratings & Reviews', Content: ReviewsPage },
      ],
    },
    {
      label: 'Dining',
      icon: UtensilsCrossed,
      pages: [
        connected('dining', 'Dining List', DiningListPage),
        connected('dining/bookings', 'Dining Book', DiningBookPage),
        connected('dining/reviews', 'Dining Review/Rating', DiningReviewsPage),
      ],
    },
    {
      label: 'Menu & Food',
      icon: Utensils,
      pages: [
        { slug: 'categories', label: 'Categories', Content: CategoriesPage },
        { slug: 'foods', label: 'Food Items', Content: ItemsPage },
        { slug: 'foods/variants', label: 'Food Variants', Content: VariantsPage },
        { slug: 'item-brands', label: 'Item Brands', Content: BrandsPage },
        { slug: 'addons', label: 'Add-ons', Content: AddonsPage },
        { slug: 'combos', label: 'Combo Offers', Content: CombosPage },
        { slug: 'store-99', label: 'Store 99', Content: Store99Page },
        { slug: 'stock', label: 'Dish Availability', Content: StockPage },
        { slug: 'food-approval', label: 'Food Approvals', Content: FoodApprovalsPage },
      ],
    },
    {
      label: 'Payments',
      icon: CreditCard,
      pages: [
        connected('payments/overview', 'Overview', PaymentsOverviewPage),
        connected('payments/all', 'All Payments', PaymentsPage),
        connected('payments/offline', 'Offline Payments', OfflinePaymentsPage),
        connected('payments/refunded', 'Refunded Payments', RefundedPaymentsPage),
        { slug: 'platform-settings/integrations', label: 'Payment Gateway Settings', Content: PaymentGatewayPage },
      ],
    },
    {
      label: 'Finance & Settlements',
      icon: Wallet,
      pages: [
        connected('finance', 'Overview', FinanceOverviewPage),
        { slug: 'restaurant-withdraws', label: 'Restaurant Settlements', Content: RestaurantSettlementsPage },
        { slug: 'restaurant-withdraw-requests', label: 'Withdrawal Requests', Content: WithdrawalRequestsPage },
        { slug: 'finance/cash-reconciliation', label: 'Cash Reconciliation', Content: CashReconciliationPage },
        { slug: 'finance/commissions', label: 'Commission Reports', Content: CommissionReportPage },
        { slug: 'finance/tax', label: 'Tax & GST', Content: TaxPage },
        { slug: 'transaction-report', label: 'Transaction History', Content: TransactionHistoryPage },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'banners', label: 'Banners & Sliders', Content: BannersPage },
        { slug: 'coupons', label: 'Coupons & Discounts', Content: CouponsPage },
        { slug: 'cashback', label: 'Cashback Offers', Content: CashbackPage },
        { slug: 'referral-settings', label: 'Refer & Earn', Content: ReferralPage },
      ],
    },
    {
      label: 'Zones & Pricing',
      icon: Map,
      pages: [
        { slug: 'zone-setup', label: 'Delivery Zones', Content: DeliveryZonesPage },
        { slug: 'fee-settings', label: 'Platform Fees & Limits', Content: FeeSettingsPage },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: ChartNoAxesCombined,
      pages: [
        connected('reports/overview', 'Business Overview', BusinessOverviewPage),
        { slug: 'order-report/regular', label: 'Order Reports', Content: OrderReportPage },
        { slug: 'restaurant-report', label: 'Restaurant Sales', Content: RestaurantSalesPage },
        connected('reports/revenue', 'Revenue & Commission', RevenuePage),
        connected('reports/delivery', 'Delivery Performance', DeliveryReportPage),
        connected('reports/customers', 'Customer Analytics', CustomerReportPage),
        { slug: 'expense-report', label: 'Expense Reports', Content: ExpensesPage },
        { slug: 'tax-report', label: 'Tax Reports', Content: TaxPage },
      ],
    },
  ],
}
