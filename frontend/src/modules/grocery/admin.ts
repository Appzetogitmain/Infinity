import {
  Activity, BarChart3, Bike, Boxes, CreditCard, LayoutDashboard, Megaphone, Settings, ShoppingBag,
  ShoppingBasket, Store, Users, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { supportPage } from '../../admin/support'
import { CategoriesPage, LowStockPage, OutOfStockPage, ProductsPage, StockPage } from './admin/Catalog'
import { CustomersPage } from './admin/Customers'
import {
  AllPaymentsPage, AssignedOrdersPage, CancellationRequestsPage, CancelledOrdersPage, FailedPaymentsPage, OfflinePaymentsPage,
  PendingPaymentsPage, RefundedPage, RefundPendingPage, SuccessfulPaymentsPage,
} from './admin/Lists'
import {
  AcceptedOrdersPage, AllOrdersPage, DashboardPage, DeliveredOrdersPage, LiveOrdersPage, OnTheWayOrdersPage,
  PackedOrdersPage, PackingOrdersPage, PendingOrdersPage,
} from './admin/Orders'
import { ExpenseReportPage, OrderReportPage, SellerSalesPage, TaxReportPage, TransactionReportPage } from './admin/Reports'
import { FeeSettingsPage } from './admin/Settings'
import { CommissionPage, StoresPage } from './admin/Stores'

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
        { slug: 'stores/joining-request', label: 'Seller Approvals', tabs: 'Pending;Rejected', columns: 'SL;Seller;Owner;Zone;Requested;Status;Action' },
        { slug: 'stores/sign-up-documents', label: 'Sign-up Documents', columns: 'Document;Required;Status;Action', action: 'Add Document' },
        { slug: 'stores/commission', label: 'Seller Commission', Content: CommissionPage },
        { slug: 'stores/reviews', label: 'Seller Reviews', columns: 'SI;Order ID;Seller;Customer;Review;Rating;Date' },
        { slug: 'stores/complaints', label: 'Seller Complaints', Content: supportPage({ module: 'grocery', kind: 'complaint', title: 'Seller Complaints' }) },
      ],
    },
    {
      label: 'Product Management',
      icon: ShoppingBasket,
      pages: [
        { slug: 'categories', label: 'Categories', Content: CategoriesPage },
        { slug: 'products', label: 'All Products', Content: ProductsPage },
        { slug: 'product-approval', label: 'Product Approvals', columns: 'S.No;Seller;Category;Item Name;Type;Status;Price;Requested Date;Action' },
        { slug: 'price-adjustment', label: 'Price Adjustment', fields: 'Seller;Zone;Category;Change', columns: 'Product;Seller;Customers pay;When;Change;Covered;By;Status', action: 'Apply' },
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
        { slug: 'delivery-partners', label: 'Delivery Partners', columns: 'SI;Name;Contact;Zone;Total Orders;Cash In Hand;Availability;Action' },
        { slug: 'delivery-partners/join-request', label: 'Join Requests', columns: 'SI;Name;Contact;Zone;Job Type;Vehicle Type;Availability;Action' },
        { slug: 'delivery-cash-limit', label: 'Delivery Cash Limit', fields: 'Cash limit;Minimum deposit', action: 'Save' },
        { slug: 'cash-limit-settlement', label: 'Cash Settlements', columns: '#;Date;Partner;ID;Amount;Status;Razorpay' },
        { slug: 'delivery-partners/reviews', label: 'Partner Reviews', columns: 'SI;Order ID;Deliveryman;Customer;Review;Rating;Date & Time' },
        { slug: 'delivery-partners/earnings', label: 'Partner Earnings', columns: 'SI;Partner;Phone;Order ID;Seller;Earning;Order Total;Status;Date' },
      ],
    },
    {
      label: 'Customer Management',
      icon: Users,
      pages: [
        { slug: 'customers', label: 'Customer List', Content: CustomersPage },
        { slug: 'subscribed-mail-list', label: 'Subscribed Users', columns: 'SI;Email;Created At', action: 'Export' },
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
        { slug: 'seller-withdraws', label: 'Seller Withdrawals', columns: 'SI;Amount;Seller Name;Seller ID;Request Time;Status;Action' },
        { slug: 'delivery-withdrawal', label: 'Delivery Withdrawals', columns: '#;Amount;Delivery Partner;ID;Request Time;Status;Action' },
        { slug: 'withdraw-method', label: 'Withdrawal Methods', columns: 'SI;Payment Method Name;Method Fields;Active Status;Default Method;Action', action: 'Add Method' },
        { slug: 'expense-report', label: 'Expense Report', Content: ExpenseReportPage },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'campaigns/basic', label: 'Basic Campaigns', columns: 'SI;Title;Date Duration;Time Duration;Status;Action', action: 'Add Campaign' },
        { slug: 'campaigns/product', label: 'Product Campaigns', columns: 'SI;Title;Date;Time;Price;Status;Action', action: 'Add Campaign' },
        { slug: 'coupons', label: 'Coupons & Discounts', columns: 'SI;Seller;Product;Coupon Code;Discount;Min Order;Usage;Status', action: 'Add Coupon' },
        { slug: 'banners', label: 'Promotional Banners', columns: 'SI;Banner Info;Zone;Banner Type;Status;Action', action: 'Add Banner' },
        { slug: 'cashback', label: 'Cashback Offers', fields: 'Title;Cashback type;Times per customer;Start date;End date', action: 'Save' },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: BarChart3,
      pages: [
        { slug: 'transaction-report', label: 'Transaction Report', Content: TransactionReportPage },
        { slug: 'order-report/regular', label: 'Order Report', Content: OrderReportPage },
        { slug: 'seller-report', label: 'Seller Sales Report', Content: SellerSalesPage },
        { slug: 'feedback-report', label: 'Customer Feedback Report', columns: 'SI;User;Rating;Experience;Category;Date;Actions', action: 'Export' },
        { slug: 'tax-report', label: 'Tax Report', Content: TaxReportPage },
      ],
    },
    {
      label: 'Support & Settings',
      icon: Settings,
      pages: [
        { slug: 'support-tickets', label: 'Support Tickets', Content: supportPage({ module: 'grocery', kind: 'ticket', title: 'Support Tickets' }) },
        { slug: 'contact-messages', label: 'Contact Messages', Content: supportPage({ module: 'grocery', kind: 'enquiry', title: 'Contact Messages' }) },
        { slug: 'safety-reports', label: 'Safety & Emergency', tabs: 'Open;In progress;Resolved', columns: 'Id;User;Issue;Priority;Status;Date;Action' },
        { slug: 'fee-settings', label: 'Fees & Order Limits', Content: FeeSettingsPage },
        { slug: 'business-setup', label: 'Store Setup & Settings', fields: 'Company name;Email;Region;Phone;Address*;State;Pincode', action: 'Save' },
      ],
    },
  ],
}
