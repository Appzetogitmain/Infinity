import { Banknote, Boxes, Building2, ChartNoAxesCombined, FileText, Image, LayoutDashboard, LifeBuoy, ReceiptText, Settings, ShoppingCart, Store, Tags } from 'lucide-react'
import type { ModuleAdmin, ModulePageSpec } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { supportPage } from '../../admin/support'
import { BannersPage, CategoriesPage } from './admin/Catalog'
import { DashboardPage, ReportsPage } from './admin/Dashboard'
import { InvoicesPage, OrdersPage, TransfersPage } from './admin/Orders'
import { BuyersPage, SuppliersPage } from './admin/People'
import { ProductsPage } from './admin/Products'
import { NegotiationsPage, QuotationsPage, RfqsPage } from './admin/Rfqs'
import { SettingsPage } from './admin/Settings'
import { WithdrawalsPage } from './admin/Withdrawals'

const page = (slug: string, label: string, Content: ModulePageSpec['Content']): ModulePageSpec => ({ slug, label, Content })

export const b2bAdmin: ModuleAdmin = {
  id: 'b2b',
  headings: [
    ['', ['Dashboard']],
    ['PURCHASES', ['Purchase Orders', 'Bank Transfers', 'GST Invoices', 'RFQ & Quotations']],
    ['BUSINESSES', ['Buyers', 'Suppliers']],
    ['CATALOG', ['Products', 'Categories', 'Banners']],
    ['MONEY', ['Withdrawals', 'Reports']],
    ['SYSTEM', ['Support', 'Settings']],
  ],
  links: [
    { ...page('', 'Dashboard', DashboardPage), icon: LayoutDashboard },
    { ...page('orders', 'Purchase Orders', OrdersPage), icon: ShoppingCart },
    { ...page('transfers', 'Bank Transfers', TransfersPage), icon: Banknote },
    { ...page('invoices', 'GST Invoices', InvoicesPage), icon: ReceiptText },
    { ...page('buyers', 'Buyers', BuyersPage), icon: Building2 },
    { ...page('products', 'Products', ProductsPage), icon: Boxes },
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
