import { Files, UserCheck } from 'lucide-react'
import type { PartnerService } from '@shared/contracts/partners'
import type { ModuleAdmin } from './moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from './partners/PartnerApplications'

/** Modules without an admin of their own yet. Their partners can already sign up and write to us. */
const waiting: PartnerService[] = ['home-services', 'repairs', 'healthcare', 'warehousing', 'b2b', 'laundry']

export const basicAdmins: ModuleAdmin[] = waiting.map((id) => {
  return {
    id,
    links: [
      { slug: '', label: 'Partner Sign-ups', icon: UserCheck, Content: partnerSignupsPage(id) },
      { slug: 'partner-documents', label: 'Partner Documents', icon: Files, Content: partnerDocumentsPage(id) },
    ],
    groups: [],
  }
})
