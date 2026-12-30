import type {
  DocumentLists,
  DocumentRule,
  PartnerApplicationDto,
  PartnerDocumentDto,
  PartnerService,
  PartnerSignupDto,
} from '@shared/contracts/partners'

/** The rules of the sign-up screens. Nothing here draws or asks the server, so it can be tested on its own. */

/** The services whose business is built into the app. The others open when their module is ready. */
export const builtServices: readonly PartnerService[] = ['restaurant', 'seller', 'fitness', 'pet-care', 'beauty', 'home-services', 'laundry', 'warehousing', 'b2b', 'healthcare']

/**
 * Opens as soon as the papers are sent: the partner fills in the business while they are checked, and one approval
 * of the module answers both. Nothing is shown to customers before it.
 */
export const opensEarly: readonly PartnerService[] = ['fitness', 'laundry']

/** "running": the partner already has a business of this kind here. The rest is what their application says. */
export type ServiceState = 'running' | PartnerApplicationDto['status']
export type MyService = { service: PartnerService; state: ServiceState; application?: PartnerApplicationDto }

/** The partner's services, in the order of the app. */
export function myServices(
  applications: readonly PartnerApplicationDto[],
  running: readonly PartnerService[],
  order: readonly PartnerService[]
): MyService[] {
  return order.flatMap((service): MyService[] => {
    const application = applications.find((one) => one.service === service)
    if (running.includes(service)) return [{ service, state: 'running', ...(application ? { application } : {}) }]
    return application ? [{ service, state: application.status, application }] : []
  })
}

export const canOpen = ({ service, state }: MyService) =>
  state === 'running' || (state === 'approved' && builtServices.includes(service)) || (state === 'pending' && opensEarly.includes(service))

/** What the list says. A business that is filled in while its papers are checked does not run yet. */
export const shownState = ({ state, application }: MyService): ServiceState =>
  state === 'running' && (application?.status === 'pending' || application?.status === 'rejected') ? application.status : state

/** Services that can still be chosen: never asked for, or not sent yet, or sent back. */
export const canChoose = (mine: readonly MyService[], service: PartnerService) => {
  const found = mine.find((one) => one.service === service)
  return !found || found.state === 'draft' || found.state === 'rejected'
}

/** Where the sign-up starts: the partner's own details, the choice of services, or the list of their services. */
export const firstScreen = (hasProfile: boolean, mine: readonly MyService[]) =>
  mine.length ? ('services' as const) : hasProfile ? ('choose' as const) : ('details' as const)

/** A paper to show, with the services that need it. No services: it is asked of every partner. */
export type Asked = { rule: DocumentRule; services: PartnerService[] }

/** The papers of every partner first, then those of the chosen services. A paper two services need shows once. */
export function papersNeeded(lists: DocumentLists, services: readonly PartnerService[]): Asked[] {
  const asked: Asked[] = (lists.all ?? []).map((rule) => ({ rule, services: [] }))
  for (const service of services) {
    for (const rule of lists[service] ?? []) {
      const found = asked.find((one) => one.rule.key === rule.key)
      if (!found) asked.push({ rule, services: [service] })
      else if (found.services.length) {
        found.services.push(service)
        if (rule.isRequired) found.rule = { ...found.rule, isRequired: true, hint: rule.hint }
      }
    }
  }
  return asked
}

export type PaperState = 'missing' | 'pending' | 'approved' | 'rejected' | 'expired'

export function paperState(document: PartnerDocumentDto | undefined, today: string): PaperState {
  if (!document) return 'missing'
  if (document.status === 'rejected') return 'rejected'
  if (document.expiresOn && document.expiresOn < today) return 'expired'
  return document.status
}

const isNeeded = (state: PaperState) => state === 'missing' || state === 'rejected' || state === 'expired'

/** The required papers that still have to be sent. */
export const stillNeeded = (asked: readonly Asked[], documents: readonly PartnerDocumentDto[], today: string) =>
  asked.filter(({ rule }) => rule.isRequired && isNeeded(paperState(documents.find((one) => one.key === rule.key), today)))

/** India is always 5:30 ahead of UTC. */
export const todayInIndia = (now: number) => new Date(now + 330 * 60_000).toISOString().slice(0, 10)

/** "20270331" typed as numbers becomes "2027-03-31". */
export function maskDay(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-')
}

/** What the partner typed at sign-up, so the restaurant or store form does not ask for it again. */
export type Prefill = {
  businessName: string
  ownerName: string
  addressLine: string
  city: string
  state: string
  pincode: string
  fssaiNumber: string
  gstNumber: string
  /** What the partner ticked under "What do you offer?". */
  offers: readonly string[]
}

export function prefillOf(signup: PartnerSignupDto, service: PartnerService): Prefill | undefined {
  const application = signup.applications.find((one) => one.service === service)
  if (!signup.profile || !application) return undefined
  const numberOf = (key: string) => signup.documents.find((one) => one.key === key)?.number ?? ''
  const { ownerName, addressLine, city, state, pincode } = signup.profile
  return {
    addressLine,
    businessName: application.businessName,
    city,
    fssaiNumber: numberOf('fssai'),
    gstNumber: numberOf('gst'),
    offers: application.offers,
    ownerName,
    pincode,
    state,
  }
}
