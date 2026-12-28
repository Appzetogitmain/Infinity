import { Files, MessageSquare, UserCheck } from 'lucide-react'
import modules from '@shared/contracts/modules.json'
import type { PartnerService } from '@shared/contracts/partners'
import type { ModuleAdmin } from './moduleAdmin'
import { partnerDocumentsPage, partnerSignupsPage } from './partners/PartnerApplications'
import { supportPage } from './support'

/** Modules without an admin of their own yet. Their partners can already sign up and write to us. */
const waiting: PartnerService[] = ['home-services', 'repairs', 'healthcare', 'warehousing', 'b2b', 'laundry']

export const basicAdmins: ModuleAdmin[] = waiting.map((id) => {
  const name = modules.find((module) => module.id === id)!.name
  return {
    id,
    links: [
      { slug: '', label: 'Partner Sign-ups', icon: UserCheck, Content: partnerSignupsPage(id) },
      { slug: 'partner-documents', label: 'Partner Documents', icon: Files, Content: partnerDocumentsPage(id) },
      { slug: 'contact-messages', label: 'Contact Messages', icon: MessageSquare, Content: supportPage({ module: id, kind: 'enquiry', title: `${name}: Contact Messages` }) },
    ],
    groups: [],
  }
})
