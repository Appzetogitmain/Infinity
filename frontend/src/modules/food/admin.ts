import {
  Activity, Bell, Bike, ChartNoAxesCombined, CreditCard, FileText, Headset, LayoutDashboard, Map,
  Megaphone, Settings, ShoppingBag, Store, Users, Utensils, Wallet,
} from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'

/* Pages, columns and fields copied from the Aodo Food admin. */
const orders = (slug: string, label: string): ModulePageSpec => ({
  slug,
  label,
  columns: 'SI;Order ID;Order Date;Order OTP;Customer;Restaurant;Food Items;Total Amount;Payment Type;Payment Status;Order Status;Actions',
  action: 'Export',
})
const payments = (slug: string, label: string): ModulePageSpec => ({
  slug,
  label,
  columns: 'SI;Order ID;Date;Customer;Restaurant;Amount;Payment Type;Payment Status;Actions',
  action: 'Export',
})
const overview = (slug: string, label: string, cards: string): ModulePageSpec => ({ slug, label, cards })
const text = (slug: string, label: string): ModulePageSpec => ({ slug: `cms/${slug}`, label, fields: 'Title;Content*', action: 'Save' })

export const foodAdmin: ModuleAdmin = {
  id: 'food',
  links: [
    {
      slug: '',
      label: 'Dashboard',
      icon: LayoutDashboard,
      cards: 'Gross revenue;Commission earned;Delivery fee;Platform fee;GST;Platform total;All orders;Pending orders;Completed orders;Total restaurants;Restaurant requests;Total delivery partners;Partner requests;Total foods;Total add-ons;Total customers',
    },
    { slug: 'status-monitor', label: 'Live Operations', icon: Activity, cards: 'Live orders;Preparing;Out for delivery;Riders online;Restaurants open;Delayed orders' },
    { slug: 'broadcast-notification', label: 'Notifications', icon: Bell, fields: 'Title;Message*;Target;Recipients', columns: 'Title;Message;Target;Recipients;Date;Action', action: 'Send' },
  ],
  groups: [
    {
      label: 'Orders',
      icon: ShoppingBag,
      pages: [
        overview('orders/overview', 'Overview', 'Total orders;Pending;Delivered;Cancelled'),
        orders('orders/all', 'All Orders'),
        orders('orders/pending', 'Pending Orders'),
        orders('orders/delivered', 'Delivered Orders'),
        orders('orders/bulk', 'Bulk Orders'),
        orders('orders/bulk-waiting', 'Bulk: Waiting for Store'),
        orders('orders/bulk-no-rider', 'Bulk: No Rider Found'),
      ],
    },
    {
      label: 'Restaurants',
      icon: Store,
      pages: [
        { slug: 'restaurants', label: 'All Restaurants', columns: 'SL;Restaurant;Owner;Zone;Rating;Status;Action', action: 'Add Restaurant' },
        { slug: 'restaurants/joining-request', label: 'Joining Requests', tabs: 'Pending;Rejected', columns: 'SL;Restaurant;Owner;Zone;Requested;Status;Action' },
        { slug: 'restaurants/document-reviews', label: 'Document Reviews', columns: 'Restaurant;Document;Requested;Action' },
        { slug: 'restaurants/sign-up-documents', label: 'Sign-up Documents', columns: 'Document;Required;Status;Action', action: 'Add Document' },
        { slug: 'restaurants/commission', label: 'Commission Rates', columns: 'SL;Restaurant;Commission;Type;Status;Action', action: 'Add Commission' },
      ],
    },
    {
      label: 'Menu & Food',
      icon: Utensils,
      pages: [
        { slug: 'categories', label: 'Categories', columns: 'Category;Owner;Zone;Diet;Status;Approval;Actions', action: 'Add Category' },
        { slug: 'foods', label: 'Food Items', columns: 'SL;Image;Title;Restaurant;Category;Action', action: 'Add Food' },
        { slug: 'foods/variants', label: 'Food Variants', columns: 'Dish;Variant;Restaurant;Price;Status;Action', action: 'Add Variant' },
        { slug: 'item-brands', label: 'Item Brands', columns: 'Brand;Dishes;Order;Active;Actions', action: 'Add Brand' },
        { slug: 'addons', label: 'Add-ons', columns: 'SL;Image;Name;Restaurant;Price;Status;Action', action: 'Add Add-on' },
        { slug: 'combos', label: 'Combo Offers', columns: 'Combo;Restaurant;Includes;Price;Status;Created;Actions', action: 'Add Combo' },
        { slug: 'store-99', label: 'Store 99', columns: 'Photo;Dish;Restaurant;Normal price;Special price;Shelf price;Status;Action', action: 'Add Dish' },
        { slug: 'stock', label: 'Dish Availability', columns: 'Dish;Restaurant;Category;Price;Available' },
        { slug: 'food-approval', label: 'Food Approvals', columns: 'S.No;Restaurant;Category;Item Name;Type;Status;Price;Packaging;Requested Date;Action' },
      ],
    },
    {
      label: 'Delivery Partners',
      icon: Bike,
      pages: [
        { slug: 'delivery-partners', label: 'All Delivery Partners', columns: 'SI;Name;Contact;Zone;Total Orders;Pocket Balance;Cash In Hand;Remaining Cash Limit;Availability;Action', action: 'Add Partner' },
        { slug: 'delivery-partners/join-request', label: 'Joining Requests', tabs: 'Pending;Rejected', columns: 'SI;Name;Contact;Zone;Job Type;Vehicle Type;Availability;Action' },
        { slug: 'delivery-partners/documents', label: 'Partner Documents', columns: 'Partner;Document;Requested;Status;Action' },
        { slug: 'zone-setup/delivery-boy-view', label: 'Live Map' },
        { slug: 'delivery-partners/assignments', label: 'Order Assignments', columns: 'Order ID;Restaurant;Partner;Assigned at;Status;Action' },
        { slug: 'delivery-partners/order-help', label: 'Order Help Requests', tabs: 'Open;In progress;Resolved;Closed', columns: 'Order ID;Partner;Issue;Status;Date;Action' },
        { slug: 'delivery-partners/history', label: 'Delivery History', columns: 'Order ID;Partner;Restaurant;Distance;Earning;Status;Date' },
        { slug: 'delivery-partners/performance', label: 'Performance & Ratings', columns: 'SI;Partner;Deliveries;Acceptance;Rating;Reviews' },
        { slug: 'cash-limit-settlement', label: 'Cash Collection', columns: '#;Date;Partner;ID;Amount;Status;Razorpay', action: 'Record Payment' },
      ],
    },
    {
      label: 'Customers',
      icon: Users,
      pages: [
        { slug: 'customers', label: 'All Customers', columns: 'Sl;Name;Contact Information;Total Order;Total Order Amount;Joining Date;Active/Inactive;Actions', action: 'Export' },
        { slug: 'customers/complaints', label: 'Customer Complaints', columns: 'Id;Customer;Order ID;Issue;Status;Date;Action' },
        { slug: 'customers/blocked', label: 'Blocked Customers', columns: 'Sl;Name;Contact;Blocked on;Reason;Actions' },
        { slug: 'support-deposits', label: 'Application Support Deposit', columns: 'Name;Contact;Amount;Status;Date;Action' },
      ],
    },
    {
      label: 'Payments',
      icon: CreditCard,
      pages: [
        overview('payments/overview', 'Overview', 'Total collected;Pending;Failed;Refunded'),
        payments('payments/all', 'All Payments'),
        payments('payments/offline', 'Offline Payments'),
        payments('payments/refunded', 'Refunded Payments'),
        { slug: 'platform-settings/integrations', label: 'Payment Gateway Settings', fields: 'Gateway;Key ID;Key Secret;Webhook Secret', action: 'Save' },
      ],
    },
    {
      label: 'Finance & Settlements',
      icon: Wallet,
      pages: [
        overview('finance', 'Overview', 'Restaurant payable;Partner payable;Commission;Tax collected'),
        { slug: 'restaurant-withdraws', label: 'Restaurant Settlements', tabs: 'Pending;Approved;Rejected', columns: 'SI;Amount;Restaurant Name;Restaurant ID;Request Time;Status;Action' },
        { slug: 'delivery-withdrawal', label: 'Delivery Partner Settlements', tabs: 'Pending;Approved;Rejected', columns: '#;Amount;Delivery Partner;ID;Request Time;Status;Action' },
        { slug: 'finance/cash-reconciliation', label: 'Cash Reconciliation', columns: 'Partner;Collected;Deposited;Difference;Date' },
        { slug: 'finance/commissions', label: 'Commission Reports', columns: 'Restaurant;Orders;Order Amount;Commission;Date' },
        { slug: 'finance/tax', label: 'Tax & GST', columns: 'SI;Income Source;Total Income;Total Tax;Action' },
        { slug: 'transaction-report', label: 'Transaction History', columns: 'SI;Order Id;Restaurant;Customer Name;Total Item Amount;Coupon Discount;Vat/Tax;Delivery Charge;Platform Fee;Order Amount', action: 'Export' },
      ],
    },
    {
      label: 'Marketing & Promotions',
      icon: Megaphone,
      pages: [
        { slug: 'banners', label: 'Banners & Sliders', columns: 'SI;Banner Info;Zone;Banner Type;Status;Action', action: 'Add Banner' },
        { slug: 'coupons', label: 'Coupons & Discounts', columns: 'SI;Restaurant;Dish;Coupon Code;Customer Scope;Discount;Price;Min Order;Usage;Status', action: 'Add Coupon' },
        { slug: 'cashback', label: 'Cashback Offers', fields: 'Title;Cashback type;Times per customer;Start date;End date', action: 'Save' },
        { slug: 'referral-settings', label: 'Refer & Earn', fields: 'Max credits per referrer;Restaurant referral limit', action: 'Save' },
      ],
    },
    {
      label: 'Zones & Pricing',
      icon: Map,
      pages: [
        { slug: 'zone-setup', label: 'Delivery Zones', tabs: 'All;Active;Inactive', columns: 'SL;Zone name;Country;Unit;Status;Action', action: 'Add Zone' },
        { slug: 'fee-settings', label: 'Delivery & Platform Fees', columns: 'Min Distance (km);Max Distance (km);Fee;Actions', action: 'Add Rule' },
      ],
    },
    {
      label: 'Reports & Analytics',
      icon: ChartNoAxesCombined,
      pages: [
        overview('reports/overview', 'Business Overview', 'Total orders;Gross revenue;Commission;Customers'),
        { slug: 'order-report/regular', label: 'Order Reports', columns: 'SI;Order Id;Restaurant;Customer Name;Total Item Amount;Coupon Discount;Vat/Tax;Delivery Charge;Platform Fee;Order Amount', action: 'Export' },
        { slug: 'restaurant-report', label: 'Restaurant Sales', columns: 'SL;Restaurant Name;Total Food;Total Order;Total Order Amount;Total Discount Given;Total Admin Commission;Total VAT/TAX;Average Ratings', action: 'Export' },
        overview('reports/revenue', 'Revenue & Commission', 'Gross revenue;Commission;Platform fee;Delivery fee'),
        overview('reports/delivery', 'Delivery Performance', 'Delivered;Average time;Late orders;Active riders'),
        overview('reports/customers', 'Customer Analytics', 'Total customers;New;Repeat;Average order value'),
        { slug: 'expense-report', label: 'Expense Reports', columns: 'SI;Order ID;Date & Time;Expense Type;Amount;Customer', action: 'Export' },
        { slug: 'tax-report', label: 'Tax Reports', columns: 'SI;Income Source;Total Income;Total Tax;Action', action: 'Export' },
      ],
    },
    {
      label: 'Help & Support',
      icon: Headset,
      pages: [
        { slug: 'support/tickets', label: 'Support Tickets', tabs: 'Open;In progress;Resolved;Closed', columns: 'Id;Source;User;Type;Issue;Priority;Status;Date;Action' },
        { slug: 'support/enquiries', label: 'Enquiries & Messages', columns: 'Name;Contact;Message;Date;Action' },
        { slug: 'support/reviews', label: 'Ratings & Reviews', tabs: 'Restaurants;Riders', columns: 'SI;Order ID;Customer;Review;Rating;Date & Time' },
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
        { slug: 'business-setup', label: 'Business Setup', fields: 'Company name;Email;Region;Phone;Address*;State;Pincode', action: 'Save' },
        { slug: 'platform-settings/brand', label: 'Brand & Contact', fields: 'Brand name;Logo URL;Support email;Support phone;Address*', action: 'Save' },
        { slug: 'order-cancellation', label: 'Cancellation Policies', fields: 'For how long', action: 'Save' },
        { slug: 'push-messages', label: 'Push Messages', fields: 'Order placed*;Order accepted*;Out for delivery*;Delivered*', action: 'Save' },
        { slug: 'notification-channels', label: 'Notification Templates', tabs: 'Customer;Restaurant;Delivery partner', columns: 'Event;Push;SMS;Email' },
        { slug: 'management/admins', label: 'Admin Users & Roles', columns: 'Account Profile;Security Level;Panels;Assigned Zones;Access Rights;Actions', action: 'Add Admin' },
      ],
    },
  ],
}
