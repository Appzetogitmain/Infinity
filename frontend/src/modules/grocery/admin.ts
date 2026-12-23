import {
  Activity, BarChart3, Bike, Boxes, CreditCard, LayoutDashboard, Megaphone, Settings, ShoppingBag,
  ShoppingBasket, Store, Users, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'

/* Pages copied from the Aodo Quick Commerce admin. */
const orders = (slug: string, label: string): ModulePageSpec => ({
  slug: `orders/${slug}`,
  label,
  columns: 'SI;Order ID;Order Date;Order OTP;Customer;Seller;Items;Total Amount;Payment Type;Payment Status;Order Status;Actions',
  action: 'Export',
})
const payments = (slug: string, label: string): ModulePageSpec => ({
  slug: `payments/${slug}`,
  label,
  columns: 'SI;Order ID;Date;Customer;Seller;Amount;Payment Type;Payment Status;Actions',
  action: 'Export',
})

export const groceryAdmin: ModuleAdmin = {
  id: 'grocery',
  links: [
    {
      slug: '',
      label: 'Dashboard',
      icon: LayoutDashboard,
      cards: 'Gross revenue;Commission earned;Delivery fee;Platform fee;All orders;Pending orders;Completed orders;Total sellers;Seller requests;Total delivery partners;Total products;Total customers',
    },
    { slug: 'status-monitor', label: 'Live Operations', icon: Activity, cards: 'Live orders;Picking;Out for delivery;Riders online;Sellers open;Delayed orders' },
  ],
  groups: [
    {
      label: 'Order Management',
      icon: ShoppingBag,
      pages: [
        orders('all', 'All Orders'),
        orders('pending', 'Pending'),
        orders('accepted', 'Accepted'),
        orders('preparing', 'Processing / Picking'),
        orders('ready-for-pickup', 'Packed / Ready'),
        orders('assigned-to-delivery', 'Assigned to Delivery'),
        orders('out-for-delivery', 'Out for Delivery'),
        orders('delivered', 'Delivered'),
        orders('cancellation-requested', 'Cancellation Requests'),
        orders('canceled', 'Cancelled'),
      ],
    },
    {
      label: 'Seller Management',
      icon: Store,
      pages: [
        { slug: 'stores', label: 'All Sellers', columns: 'SL;Seller;Owner;Zone;Approval;Active;Online;Action', action: 'Add Seller' },
        { slug: 'stores/add', label: 'Add Seller', fields: 'Seller name;Owner name;Email;Phone;Address*;State;Pincode;Zone', action: 'Save' },
        { slug: 'stores/joining-request', label: 'Seller Approvals', tabs: 'Pending;Rejected', columns: 'SL;Seller;Owner;Zone;Requested;Status;Action' },
        { slug: 'stores/sign-up-documents', label: 'Sign-up Documents', columns: 'Document;Required;Status;Action', action: 'Add Document' },
        { slug: 'stores/commission', label: 'Seller Commission', columns: 'SL;Seller;Commission;Type;Status;Action', action: 'Add Commission' },
        { slug: 'stores/reviews', label: 'Seller Reviews', columns: 'SI;Order ID;Seller;Customer;Review;Rating;Date' },
        { slug: 'stores/complaints', label: 'Seller Complaints', columns: 'Id;Seller;Customer;Issue;Status;Date;Action' },
      ],
    },
    {
      label: 'Product Management',
      icon: ShoppingBasket,
      pages: [
        { slug: 'categories', label: 'Categories', columns: 'Category;Owner;Zone;Status;Approval;Actions', action: 'Add Category' },
        { slug: 'products', label: 'All Products', columns: 'SL;Image;Title;Seller;Category;Action', action: 'Add Product' },
        { slug: 'product-approval', label: 'Product Approvals', columns: 'S.No;Seller;Category;Item Name;Type;Status;Price;Requested Date;Action' },
        { slug: 'price-adjustment', label: 'Price Adjustment', fields: 'Seller;Zone;Category;Change', columns: 'Product;Seller;Customers pay;When;Change;Covered;By;Status', action: 'Apply' },
      ],
    },
    {
      label: 'Inventory Management',
      icon: Boxes,
      pages: [
        { slug: 'stock', label: 'Stock Overview', columns: 'Product;Size;SKU;In stock;Low at;Status' },
        { slug: 'stock/low', label: 'Low Stock Alert', columns: 'Product;Size;SKU;In stock;Low at;Status' },
        { slug: 'stock/out', label: 'Out of Stock', columns: 'Product;Size;SKU;In stock;Low at;Status' },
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
        { slug: 'customers', label: 'Customer List', columns: 'Sl;Name;Contact Information;Total Order;Total Order Amount;Joining Date;Active/Inactive;Actions' },
        { slug: 'subscribed-mail-list', label: 'Subscribed Users', columns: 'SI;Email;Created At', action: 'Export' },
      ],
    },
    {
      label: 'Payments & Refunds',
      icon: CreditCard,
      pages: [
        payments('all', 'All Payments'),
        payments('pending', 'Payment Pending'),
        payments('successful', 'Successful Payments'),
        payments('failed', 'Payment Failed'),
        payments('offline', 'Offline Payments'),
        payments('refund-pending', 'Refund Pending'),
        payments('refunded', 'Refunded'),
      ],
    },
    {
      label: 'Finance & Settlements',
      icon: Wallet,
      pages: [
        { slug: 'seller-withdraws', label: 'Seller Withdrawals', columns: 'SI;Amount;Seller Name;Seller ID;Request Time;Status;Action' },
        { slug: 'delivery-withdrawal', label: 'Delivery Withdrawals', columns: '#;Amount;Delivery Partner;ID;Request Time;Status;Action' },
        { slug: 'withdraw-method', label: 'Withdrawal Methods', columns: 'SI;Payment Method Name;Method Fields;Active Status;Default Method;Action', action: 'Add Method' },
        { slug: 'expense-report', label: 'Expense Report', columns: 'SI;Order ID;Date & Time;Expense Type;Amount;Customer', action: 'Export' },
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
        { slug: 'transaction-report', label: 'Transaction Report', columns: 'SI;Order Id;Seller;Customer Name;Total Item Amount;Coupon Discount;Vat/Tax;Delivery Charge;Platform Fee;Order Amount', action: 'Export' },
        { slug: 'order-report/regular', label: 'Order Report', columns: 'SI;Order Id;Seller;Customer Name;Total Item Amount;Delivery Charge;Order Amount', action: 'Export' },
        { slug: 'seller-report', label: 'Seller Sales Report', columns: 'SL;Seller Name;Total Product;Total Order;Total Order Amount;Total Admin Commission;Average Ratings', action: 'Export' },
        { slug: 'feedback-report', label: 'Customer Feedback Report', columns: 'SI;User;Rating;Experience;Category;Date;Actions', action: 'Export' },
        { slug: 'tax-report', label: 'Tax Report', columns: 'SI;Income Source;Total Income;Total Tax;Action', action: 'Export' },
      ],
    },
    {
      label: 'Support & Settings',
      icon: Settings,
      pages: [
        { slug: 'support-tickets', label: 'Support Tickets', columns: 'Id;Source;User;Seller;Category;Issue;Status;Date;Action' },
        { slug: 'contact-messages', label: 'Contact Messages', columns: 'Name;Contact;Message;Date;Action' },
        { slug: 'safety-reports', label: 'Safety & Emergency', tabs: 'Open;In progress;Resolved', columns: 'Id;User;Issue;Priority;Status;Date;Action' },
        { slug: 'business-setup', label: 'Store Setup & Settings', fields: 'Company name;Email;Region;Phone;Address*;State;Pincode', action: 'Save' },
      ],
    },
  ],
}
