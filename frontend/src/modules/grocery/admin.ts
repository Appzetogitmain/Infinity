import {
  Activity, BarChart3, Boxes, CreditCard, IndianRupee, LayoutDashboard, Megaphone, ShoppingBag,
  ShoppingBasket, Store, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import {
  CategoriesPage, LowStockPage, OutOfStockPage, PriceAdjustmentPage, ProductApprovalsPage, ProductsPage, StockPage,
} from './admin/Catalog'
import { FeedbackPage } from './admin/Feedback'
import {
  AllPaymentsPage, AssignedOrdersPage, CancellationRequestsPage, CancelledOrdersPage, FailedPaymentsPage, OfflinePaymentsPage,
  PendingPaymentsPage, RefundedPage, RefundPendingPage, SuccessfulPaymentsPage,
} from './admin/Lists'
import { BannersPage } from './admin/MarketingBanners'
import { BasicCampaignsPage, ProductCampaignsPage } from './admin/MarketingCampaigns'
import { CashbackPage } from './admin/MarketingCashback'
import { CouponsPage } from './admin/MarketingCoupons'
import { WithdrawalMethodsPage } from './admin/MoneyMethods'
import { SellerWithdrawalsPage } from './admin/MoneySellerWithdrawals'
import { SellerSettlementsPage } from './admin/SellerSettlements'
import {
  AcceptedOrdersPage, AllOrdersPage, DashboardPage, DeliveredOrdersPage, LiveOrdersPage, OnTheWayOrdersPage,
  PackedOrdersPage, PackingOrdersPage, PendingOrdersPage,
} from './admin/Orders'
import { ExpenseReportPage, OrderReportPage, SellerSalesPage, TaxReportPage, TransactionReportPage } from './admin/Reports'
import { SafetyPage } from './admin/Safety'
import { FeeSettingsPage, UserDeliveryFeePage } from './admin/Settings'
import { CommissionPage, SellerReviewsPage, StoresPage } from './admin/Stores'

/* Pages copied from the Aodo Quick Commerce admin. A page with `Content` is connected to the API. */
const orders = (slug: string, label: string, Content?: ModulePageSpec['Content']): ModulePageSpec => ({
  slug: `orders/${slug}`,
  label,
  columns: 'SI;Order ID;Order Date;Order OTP;Customer;Seller;Items;Total Amount;Payment Type;Payment Status;Order Status;Actions',
  action: 'Export',
  Content,
})
const payments = (slug: string, label: string, Content: ModulePageSpec['Content']): ModulePageSpec => ({
  slug: `payments/${slug}`,
  label,
  Content,
})

/** What Grocery adds to Global > Captain Management. */
export const groceryCaptainPages = {
  orderHelp: supportPage({ module: 'grocery', kind: 'order_help', title: 'Grocery Order Help' }),
}

/** Shown in Global > Safety & SOS. */
export const grocerySafetyPage = SafetyPage

export const groceryAdmin: ModuleAdmin = {
  id: 'grocery',
  listGroups: true,
  links: [
    {
      slug: '',
      label: 'Dashboard',
      icon: LayoutDashboard,
      Content: DashboardPage,
      cards: 'Gross revenue;Commission earned;Delivery fee;Platform fee;All orders;Pending orders;Completed orders;Total sellers;Seller requests;Total delivery partners;Total products;Total customers',
    },
    { slug: 'status-monitor', label: 'Live Operations', icon: Activity, Content: LiveOrdersPage },
  ],
  groups: [
    {
      label: 'Orders',
      heading: 'Order Management',
      icon: ShoppingBag,
      pages: [
        orders('all', 'All Orders', AllOrdersPage),
        orders('pending', 'Pending', PendingOrdersPage),
        orders('accepted', 'Accepted', AcceptedOrdersPage),
        orders('preparing', 'Processing / Picking', PackingOrdersPage),
        orders('ready-for-pickup', 'Packed / Ready', PackedOrdersPage),
        orders('assigned-to-delivery', 'Assigned to Delivery', AssignedOrdersPage),
        orders('out-for-delivery', 'Out for Delivery', OnTheWayOrdersPage),
        orders('delivered', 'Delivered', DeliveredOrdersPage),
        orders('cancellation-requested', 'Cancellation Requests', CancellationRequestsPage),
        orders('canceled', 'Cancelled', CancelledOrdersPage),
      ],
    },
    {
      label: 'Seller Management',
      icon: Store,
      pages: [
        { slug: 'stores', label: 'All Sellers', Content: StoresPage },
        { slug: 'partner-signups', label: 'Vendor App Sign-ups', Content: partnerSignupsPage('seller') },
        { slug: 'partner-documents', label: 'Vendor App Documents', Content: partnerDocumentsPage('seller') },
        { slug: 'stores/reviews', label: 'Seller Reviews', Content: SellerReviewsPage },
      ],
    },
    {
      label: 'Product Management',
      icon: ShoppingBasket,
      pages: [
        { slug: 'categories', label: 'Categories', Content: CategoriesPage },
        { slug: 'products', label: 'All Products', Content: ProductsPage },
        { slug: 'product-approval', label: 'Product Approvals', Content: ProductApprovalsPage },
        { slug: 'price-adjustment', label: 'Price Adjustment', Content: PriceAdjustmentPage },
      ],
    },
    {
      label: 'Inventory Management',
      icon: Boxes,
      pages: [
        { slug: 'stock', label: 'Stock Overview', Content: StockPage },
        { slug: 'stock/low', label: 'Low Stock Alert', Content: LowStockPage },
        { slug: 'stock/out', label: 'Out of Stock', Content: OutOfStockPage },
      ],
    },
    {
      label: 'Finance Management',
      icon: IndianRupee,
      pages: [
        { slug: 'stores/commission', label: 'Seller Commissions', Content: CommissionPage },
        { slug: 'fee-settings', label: 'Platform Rates & Fees', Content: FeeSettingsPage },
        { slug: 'delivery-fee/user', label: 'User Side Delivery Fee', Content: UserDeliveryFeePage },
        { slug: 'seller-settlements', label: 'Seller Settlements', Content: SellerSettlementsPage },
        { slug: 'seller-withdraws', label: 'Withdrawal Requests', Content: SellerWithdrawalsPage },
        { slug: 'withdraw-method', label: 'Withdrawal Methods', Content: WithdrawalMethodsPage },
      ],
    },
    {
      label: 'Payments & Refunds',
      icon: CreditCard,
      pages: [
        payments('all', 'All Payments', AllPaymentsPage),
        payments('pending', 'Payment Pending', PendingPaymentsPage),
        payments('successful', 'Successful Payments', SuccessfulPaymentsPage),
        payments('failed', 'Payment Failed', FailedPaymentsPage),
        payments('offline', 'Offline Payments', OfflinePaymentsPage),
        payments('refund-pending', 'Refund Pending', RefundPendingPage),
        payments('refunded', 'Refunded', RefundedPage),
      ],
    },
    {
      label: 'Finance & Settlements',
      icon: Wallet,
      pages: [
        { slug: 'expense-report', label: 'Expense Report', Content: ExpenseReportPage },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'campaigns/basic', label: 'Basic Campaigns', Content: BasicCampaignsPage },
        { slug: 'campaigns/product', label: 'Product Campaigns', Content: ProductCampaignsPage },
        { slug: 'coupons', label: 'Coupons & Discounts', Content: CouponsPage },
        { slug: 'banners', label: 'Promotional Banners', Content: BannersPage },
        { slug: 'cashback', label: 'Cashback Offers', Content: CashbackPage },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: BarChart3,
      pages: [
        { slug: 'transaction-report', label: 'Transaction Report', Content: TransactionReportPage },
        { slug: 'order-report/regular', label: 'Order Report', Content: OrderReportPage },
        { slug: 'seller-report', label: 'Seller Sales Report', Content: SellerSalesPage },
        { slug: 'feedback-report', label: 'Customer Feedback Report', Content: FeedbackPage },
        { slug: 'tax-report', label: 'Tax Report', Content: TaxReportPage },
      ],
    },
  ],
}
