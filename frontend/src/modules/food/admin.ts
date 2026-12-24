import {
  Activity, Bell, Bike, ChartNoAxesCombined, CreditCard, FileText, Headset, LayoutDashboard, Map,
  Megaphone, Settings, ShoppingBag, Store, Users, Utensils, Wallet,
} from 'lucide-react'
import { createElement } from 'react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { AdminUsersPage, staffModuleOf } from '../../admin/staff'
import { supportPage } from '../../admin/support'
import { BannersPage } from './admin/Banners'
import { BrandsPage } from './admin/Brands'
import { BrandPage, BusinessSetupPage, textPages, type TextPage } from './admin/Content'
import { CouponsPage } from './admin/Coupons'
import { DocumentReviewsPage, PartnerDocumentsPage, SignUpDocumentsPage } from './admin/Documents'
import { LiveMapPage } from './admin/LiveMap'
import { DeliveryZonesPage } from './admin/Zones'
import { BlockedCustomersPage, CustomersPage } from './admin/Customers'
import { DriversPage, DriverRequestsPage } from './admin/Drivers'
import { AddonsPage, CategoriesPage, FoodApprovalsPage, ItemsPage, StockPage, Store99Page, VariantsPage } from './admin/Menu'
import {
  AllOrdersPage, AssignmentsPage, DeliveredOrdersPage, DeliveryHistoryPage, ExpensesPage, OrderReportPage, PaymentsPage,
  PendingOrdersPage,
} from './admin/Orders'
import { CashCollectionPage, CashReconciliationPage, DriverSettlementsPage, RestaurantSettlementsPage } from './admin/Payouts'
import {
  BusinessOverviewPage, CommissionReportPage, CustomerReportPage, DeliveryReportPage, FinanceOverviewPage, LiveOperationsPage,
  PaymentsOverviewPage, PerformancePage, RestaurantSalesPage, RevenuePage, TaxPage,
} from './admin/Reports'
import { CommissionPage, RestaurantRequestsPage, RestaurantsPage } from './admin/Restaurants'
import { ReviewsPage } from './admin/Reviews'
import { CancellationPage, FeeSettingsPage } from './admin/Settings'
import { DashboardPage, OrdersOverviewPage } from './admin/Summary'

/* Pages, columns and fields copied from the Aodo Food admin. A page with `Content` is connected to the API. */
const orders = (slug: string, label: string, Content?: ModulePageSpec['Content']): ModulePageSpec => ({
  slug,
  label,
  columns: 'SI;Order ID;Order Date;Order OTP;Customer;Restaurant;Food Items;Total Amount;Payment Type;Payment Status;Order Status;Actions',
  action: 'Export',
  Content,
})
const payments = (slug: string, label: string): ModulePageSpec => ({
  slug,
  label,
  columns: 'SI;Order ID;Date;Customer;Restaurant;Amount;Payment Type;Payment Status;Actions',
  action: 'Export',
})
const connected = (slug: string, label: string, Content: ModulePageSpec['Content']): ModulePageSpec => ({ slug, label, Content })
const text = (slug: TextPage, label: string) => connected(`cms/${slug}`, label, textPages[slug])

/** Who may sign in to the panel, and which parts of Food each role may open. */
function AdminUsers() {
  return createElement(AdminUsersPage, { modules: [staffModuleOf(foodAdmin, 'Food')] })
}

export const foodAdmin: ModuleAdmin = {
  id: 'food',
  headings: [
    ['', ['Dashboard', 'Live Operations']],
    ['ORDER MANAGEMENT', ['Orders']],
    ['FOOD MANAGEMENT', ['Menu & Food']],
    ['RESTAURANT MANAGEMENT', ['Restaurants', 'Zones & Pricing']],
    ['DELIVERYMAN MANAGEMENT', ['Delivery Partners']],
    ['CUSTOMER MANAGEMENT', ['Customers']],
    ['TRANSACTION MANAGEMENT', ['Payments', 'Finance & Settlements']],
    ['PROMOTIONS MANAGEMENT', ['Marketing & Promotions']],
    ['REPORT MANAGEMENT', ['Reports & Analytics']],
    ['HELP & SUPPORT', ['Help & Support', 'Notifications']],
    ['SYSTEM SETTINGS', ['CMS Pages', 'Settings & Configuration']],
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
    { slug: 'broadcast-notification', label: 'Notifications', icon: Bell, fields: 'Title;Message*;Target;Recipients', columns: 'Title;Message;Target;Recipients;Date;Action', action: 'Send' },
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
        orders('orders/bulk', 'Bulk Orders'),
        orders('orders/bulk-waiting', 'Bulk: Waiting for Store'),
        orders('orders/bulk-no-rider', 'Bulk: No Rider Found'),
      ],
    },
    {
      label: 'Restaurants',
      icon: Store,
      pages: [
        { slug: 'restaurants', label: 'All Restaurants', Content: RestaurantsPage },
        { slug: 'restaurants/joining-request', label: 'Joining Requests', Content: RestaurantRequestsPage },
        { slug: 'restaurants/document-reviews', label: 'Document Reviews', Content: DocumentReviewsPage },
        { slug: 'restaurants/sign-up-documents', label: 'Sign-up Documents', Content: SignUpDocumentsPage },
        { slug: 'restaurants/commission', label: 'Commission Rates', Content: CommissionPage },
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
        { slug: 'combos', label: 'Combo Offers', columns: 'Combo;Restaurant;Includes;Price;Status;Created;Actions', action: 'Add Combo' },
        { slug: 'store-99', label: 'Store 99', Content: Store99Page },
        { slug: 'stock', label: 'Dish Availability', Content: StockPage },
        { slug: 'food-approval', label: 'Food Approvals', Content: FoodApprovalsPage },
      ],
    },
    {
      label: 'Delivery Partners',
      icon: Bike,
      pages: [
        { slug: 'delivery-partners', label: 'All Delivery Partners', Content: DriversPage },
        { slug: 'delivery-partners/join-request', label: 'Joining Requests', Content: DriverRequestsPage },
        { slug: 'delivery-partners/documents', label: 'Partner Documents', Content: PartnerDocumentsPage },
        { slug: 'zone-setup/delivery-boy-view', label: 'Live Map', Content: LiveMapPage },
        { slug: 'delivery-partners/assignments', label: 'Order Assignments', Content: AssignmentsPage },
        { slug: 'delivery-partners/order-help', label: 'Order Help Requests', Content: supportPage({ module: 'food', kind: 'order_help', title: 'Order Help Requests' }) },
        { slug: 'delivery-partners/history', label: 'Delivery History', Content: DeliveryHistoryPage },
        { slug: 'delivery-partners/performance', label: 'Performance & Ratings', Content: PerformancePage },
        { slug: 'cash-limit-settlement', label: 'Cash Collection', Content: CashCollectionPage },
      ],
    },
    {
      label: 'Customers',
      icon: Users,
      pages: [
        { slug: 'customers', label: 'All Customers', Content: CustomersPage },
        { slug: 'customers/complaints', label: 'Customer Complaints', Content: supportPage({ module: 'food', kind: 'complaint', title: 'Customer Complaints' }) },
        { slug: 'customers/blocked', label: 'Blocked Customers', Content: BlockedCustomersPage },
        { slug: 'support-deposits', label: 'Application Support Deposit', columns: 'Name;Contact;Amount;Status;Date;Action' },
      ],
    },
    {
      label: 'Payments',
      icon: CreditCard,
      pages: [
        connected('payments/overview', 'Overview', PaymentsOverviewPage),
        connected('payments/all', 'All Payments', PaymentsPage),
        connected('payments/offline', 'Offline Payments', PaymentsPage),
        payments('payments/refunded', 'Refunded Payments'),
        { slug: 'platform-settings/integrations', label: 'Payment Gateway Settings', fields: 'Gateway;Key ID;Key Secret;Webhook Secret', action: 'Save' },
      ],
    },
    {
      label: 'Finance & Settlements',
      icon: Wallet,
      pages: [
        connected('finance', 'Overview', FinanceOverviewPage),
        { slug: 'restaurant-withdraws', label: 'Restaurant Settlements', Content: RestaurantSettlementsPage },
        { slug: 'delivery-withdrawal', label: 'Delivery Partner Settlements', Content: DriverSettlementsPage },
        { slug: 'finance/cash-reconciliation', label: 'Cash Reconciliation', Content: CashReconciliationPage },
        { slug: 'finance/commissions', label: 'Commission Reports', Content: CommissionReportPage },
        { slug: 'finance/tax', label: 'Tax & GST', Content: TaxPage },
        { slug: 'transaction-report', label: 'Transaction History', Content: OrderReportPage },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'banners', label: 'Banners & Sliders', Content: BannersPage },
        { slug: 'coupons', label: 'Coupons & Discounts', Content: CouponsPage },
        { slug: 'cashback', label: 'Cashback Offers', fields: 'Title;Cashback type;Times per customer;Start date;End date', action: 'Save' },
        { slug: 'referral-settings', label: 'Refer & Earn', fields: 'Max credits per referrer;Restaurant referral limit', action: 'Save' },
      ],
    },
    {
      label: 'Zones & Pricing',
      icon: Map,
      pages: [
        { slug: 'zone-setup', label: 'Delivery Zones', Content: DeliveryZonesPage },
        { slug: 'fee-settings', label: 'Delivery & Platform Fees', Content: FeeSettingsPage },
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
    {
      label: 'Help & Support',
      icon: Headset,
      pages: [
        { slug: 'support/tickets', label: 'Support Tickets', Content: supportPage({ module: 'food', kind: 'ticket', title: 'Support Tickets' }) },
        { slug: 'support/enquiries', label: 'Enquiries & Messages', Content: supportPage({ module: 'food', kind: 'enquiry', title: 'Enquiries & Messages' }) },
        { slug: 'support/reviews', label: 'Ratings & Reviews', Content: ReviewsPage },
      ],
    },
    {
      label: 'CMS Pages',
      icon: FileText,
      pages: [
        text('about-us', 'About Us'),
        text('terms-and-conditions', 'Terms & Conditions'),
        text('privacy-policy', 'Privacy Policy'),
        text('cancellation-policy', 'Cancellation Policy'),
        text('refund-policy', 'Refund Policy'),
        text('delivery-policy', 'Delivery Policy'),
        text('faq', 'FAQ'),
        text('how-it-works', 'How It Works'),
        text('restaurant-partner-terms', 'Restaurant Partner Terms'),
        text('delivery-partner-terms', 'Delivery Partner Terms'),
        text('commission-policy', 'Commission Policy'),
        text('packaging-policy', 'Packaging Policy'),
      ],
    },
    {
      label: 'Settings & Configuration',
      icon: Settings,
      pages: [
        { slug: 'business-setup', label: 'Business Setup', Content: BusinessSetupPage },
        { slug: 'platform-settings/brand', label: 'Brand & Contact', Content: BrandPage },
        { slug: 'fee-settings', label: 'Order Configuration' },
        { slug: 'order-cancellation', label: 'Cancellation Policies', Content: CancellationPage },
        { slug: 'push-messages', label: 'Push Messages', fields: 'Order placed*;Order accepted*;Out for delivery*;Delivered*', action: 'Save' },
        { slug: 'notification-channels', label: 'Notification Templates', tabs: 'Customer;Restaurant;Delivery partner', columns: 'Event;Push;SMS;Email' },
        { slug: 'cms/about-us', label: 'Legal & Policy Pages' },
        { slug: 'management/admins', label: 'Admin Users & Roles', Content: AdminUsers },
      ],
    },
  ],
}
