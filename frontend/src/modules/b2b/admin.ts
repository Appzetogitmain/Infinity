import { Banknote, Boxes, Building2, ChartNoAxesCombined, FileText, House, Image, LayoutDashboard, LifeBuoy, Package, ReceiptText, Settings, ShoppingCart, Store, Tags, Ticket, Truck } from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { BannersPage, CategoriesPage } from './admin/Catalog'
import { DashboardPage, ReportsPage } from './admin/Dashboard'
import { InvoicesPage, OrdersPage, TransfersPage } from './admin/Orders'
import { BuyersPage, SuppliersPage } from './admin/People'
import { HomePage } from './admin/HomePage'
import { OffersPage } from './admin/Offers'
import { ProductsPage } from './admin/Products'
import { PurchasesPage } from './admin/Purchases'
import { NegotiationsPage, QuotationsPage, RfqsPage } from './admin/Rfqs'
import { SettingsPage } from './admin/Settings'
import { StockPage } from './admin/Stock'
import { WithdrawalsPage } from './admin/Withdrawals'

const page = (slug: string, label: string, Content: ModulePageSpec['Content']): ModulePageSpec => ({ slug, label, Content })

export const b2bAdmin: ModuleAdmin = {
  id: 'b2b',
  headings: [
    ['', ['Dashboard']],
    ['WE SELL TO SUPPLIERS', ['Our Products', 'Supplier Purchases', 'Offers']],
    ['SUPPLIERS SELL TO BUYERS', ['Supplier Stock', 'Buyer Orders', 'GST Invoices', 'RFQ & Quotations']],
    ['BUSINESSES', ['Suppliers', 'Buyers']],
    ['APP', ['Home Page', 'Categories', 'Banners']],
    ['MONEY', ['Bank Transfers', 'Withdrawals', 'Reports']],
    ['SYSTEM', ['Support', 'Settings']],
  ],
  links: [
    { ...page('', 'Dashboard', DashboardPage), icon: LayoutDashboard },
    { ...page('stock', 'Our Products', StockPage), icon: Package },
    { ...page('purchases', 'Supplier Purchases', PurchasesPage), icon: Truck },
    { ...page('offers', 'Offers', OffersPage), icon: Ticket },
    { ...page('orders', 'Buyer Orders', OrdersPage), icon: ShoppingCart },
    { ...page('transfers', 'Bank Transfers', TransfersPage), icon: Banknote },
    { ...page('invoices', 'GST Invoices', InvoicesPage), icon: ReceiptText },
    { ...page('buyers', 'Buyers', BuyersPage), icon: Building2 },
    { ...page('products', 'Supplier Stock', ProductsPage), icon: Boxes },
    { ...page('home', 'Home Page', HomePage), icon: House },
    { ...page('categories', 'Categories', CategoriesPage), icon: Tags },
    { ...page('banners', 'Banners', BannersPage), icon: Image },
    { ...page('withdrawals', 'Withdrawals', WithdrawalsPage), icon: Banknote },
    { ...page('reports', 'Reports', ReportsPage), icon: ChartNoAxesCombined },
    { ...page('settings', 'Settings', SettingsPage), icon: Settings },
  ],
  groups: [
    { label: 'RFQ & Quotations', icon: FileText, pages: [page('rfqs', 'Requests (RFQ)', RfqsPage), page('quotations', 'Quotations', QuotationsPage), page('negotiations', 'Negotiations', NegotiationsPage)] },
    {
      label: 'Suppliers',
      icon: Store,
      pages: [page('suppliers', 'All Suppliers', SuppliersPage), page('partner-signups', 'Verification', partnerSignupsPage('b2b')), page('partner-documents', 'Documents', partnerDocumentsPage('b2b'))],
    },
    { label: 'Support', icon: LifeBuoy, pages: [page('support', 'Support Tickets', supportPage({ module: 'b2b', kind: 'ticket', title: 'B2B: Support Tickets' }))] },
  ],
}
