import { Boxes, FileText, Files, Receipt, UserCheck, Warehouse } from 'lucide-react'
import type { ModuleAdmin } from '../../admin/moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from '../../admin/partners/PartnerApplications'
import { ContractsPage, InvoicesPage, StockPage, WarehousesPage } from './admin/Pages'

export const warehousingAdmin: ModuleAdmin = {
  id: 'warehousing',
  links: [
    { slug: '', label: 'Warehouses', icon: Warehouse, Content: WarehousesPage },
    { slug: 'contracts', label: 'Storage Contracts', icon: FileText, Content: ContractsPage },
    { slug: 'invoices', label: 'Storage Invoices', icon: Receipt, Content: InvoicesPage },
    { slug: 'stock', label: 'Stock & Movements', icon: Boxes, Content: StockPage },
    { slug: 'partner-signups', label: 'Partner Sign-ups', icon: UserCheck, Content: partnerSignupsPage('warehousing') },
    { slug: 'partner-documents', label: 'Partner Documents', icon: Files, Content: partnerDocumentsPage('warehousing') },
  ],
  groups: [],
}
