import {
  Activity, BarChart3, Bike, Boxes, CreditCard, LayoutDashboard, Megaphone, Settings, ShoppingBag,
  ShoppingBasket, Store, Users, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { supportPage } from '../../admin/support'
import { BusinessSetupPage } from './admin/BusinessSetup'
import {
  CategoriesPage, LowStockPage, OutOfStockPage, PriceAdjustmentPage, ProductApprovalsPage, ProductsPage, StockPage,
} from './admin/Catalog'
import { CustomersPage } from './admin/Customers'
import { FeedbackPage } from './admin/Feedback'
import {
  CashSettlementsPage, DeliveryCashLimitPage, DeliveryWithdrawalsPage, PartnerEarningsPage, PartnerReviewsPage,
} from './admin/DeliveryMoney'
import { DeliveryPartnersPage, JoinRequestsPage } from './admin/DeliveryPartners'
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
import {
  AcceptedOrdersPage, AllOrdersPage, DashboardPage, DeliveredOrdersPage, LiveOrdersPage, OnTheWayOrdersPage,
  PackedOrdersPage, PackingOrdersPage, PendingOrdersPage,
} from './admin/Orders'
import { ExpenseReportPage, OrderReportPage, SellerSalesPage, TaxReportPage, TransactionReportPage } from './admin/Reports'
import { SafetyPage } from './admin/Safety'
import { FeeSettingsPage } from './admin/Settings'
import { SubscribersPage } from './admin/Subscribers'
import { CommissionPage, SellerApprovalsPage, SellerReviewsPage, SignUpDocumentsPage, StoresPage } from './admin/Stores'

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

export const groceryAdmin: ModuleAdmin = {
  id: 'grocery',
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
      label: 'Order Management',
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
        { slug: 'stores/joining-request', label: 'Seller Approvals', Content: SellerApprovalsPage },
        { slug: 'stores/sign-up-documents', label: 'Sign-up Documents', Content: SignUpDocumentsPage },
        { slug: 'stores/commission', label: 'Seller Commission', Content: CommissionPage },
        { slug: 'stores/reviews', label: 'Seller Reviews', Content: SellerReviewsPage },
        { slug: 'stores/complaints', label: 'Seller Complaints', Content: supportPage({ module: 'grocery', kind: 'complaint', title: 'Seller Complaints' }) },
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
      label: 'Delivery Management',
      icon: Bike,
      pages: [
        { slug: 'delivery-partners', label: 'Delivery Partners', Content: DeliveryPartnersPage },
        { slug: 'delivery-partners/join-request', label: 'Join Requests', Content: JoinRequestsPage },
        { slug: 'delivery-cash-limit', label: 'Delivery Cash Limit', Content: DeliveryCashLimitPage },
        { slug: 'cash-limit-settlement', label: 'Cash Settlements', Content: CashSettlementsPage },
        { slug: 'delivery-partners/reviews', label: 'Partner Reviews', Content: PartnerReviewsPage },
        { slug: 'delivery-partners/earnings', label: 'Partner Earnings', Content: PartnerEarningsPage },
      ],
    },
    {
      label: 'Customer Management',
      icon: Users,
      pages: [
        { slug: 'customers', label: 'Customer List', Content: CustomersPage },
        { slug: 'subscribed-mail-list', label: 'Subscribed Users', Content: SubscribersPage },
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
        { slug: 'seller-withdraws', label: 'Seller Withdrawals', Content: SellerWithdrawalsPage },
        { slug: 'delivery-withdrawal', label: 'Delivery Withdrawals', Content: DeliveryWithdrawalsPage },
        { slug: 'withdraw-method', label: 'Withdrawal Methods', Content: WithdrawalMethodsPage },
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
    {
      label: 'Support & Settings',
      icon: Settings,
      pages: [
        { slug: 'support-tickets', label: 'Support Tickets', Content: supportPage({ module: 'grocery', kind: 'ticket', title: 'Support Tickets' }) },
        { slug: 'contact-messages', label: 'Contact Messages', Content: supportPage({ module: 'grocery', kind: 'enquiry', title: 'Contact Messages' }) },
        { slug: 'safety-reports', label: 'Safety & Emergency', Content: SafetyPage },
        { slug: 'fee-settings', label: 'Fees & Order Limits', Content: FeeSettingsPage },
        { slug: 'business-setup', label: 'Store Setup & Settings', Content: BusinessSetupPage },
      ],
    },
  ],
}
