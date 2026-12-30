import { documentScopes, partnerServices, type DocumentLists, type PartnerService } from '@contracts/partners'

/**
 * Which requests of the admin panel a module admin (an admin with a role) may make, without the database, so it
 * can be tested alone. An Owner has no role, may make every request, and never comes here.
 *
 * Everything that is not listed here is refused, so a new shared route stays closed until someone opens it.
 */

export type StaffRequest = {
  method: string
  /** The address after /api/v1, as it was sent, such as "/food/admin/orders". */
  path: string
  query: Record<string, unknown>
}

export type Reach =
  | 'open'
  | 'closed'
  /** Open only if the thing with this id belongs to one of the admin's modules: `staff.gate.ts` looks it up. */
  | { check: 'application' | 'partner-paper' | 'ticket' | 'food-paper'; id: string }

/** The services partners sign up for in these modules. Mobility has none: its captains are in Global. */
export function servicesOf(modules: string[]): PartnerService[] {
  const names = modules.map((id) => (id === 'food' ? 'restaurant' : id === 'grocery' ? 'seller' : id))
  return partnerServices.filter((service) => names.includes(service))
}

/** A module admin changes the documents of their own partners, not those of others or of every partner. */
export function changesOnlyOwnLists(current: DocumentLists, sent: DocumentLists, modules: string[]) {
  const own: string[] = servicesOf(modules)
  return documentScopes.every((scope) => own.includes(scope) || JSON.stringify(current[scope]) === JSON.stringify(sent[scope]))
}

const uuid = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'
const application = new RegExp(`^/admin/partners/applications/${uuid}(?:/decision)?$`)
const partnerPaper = new RegExp(`^/admin/partners/documents/${uuid}/(?:file|decision)$`)
const ticket = new RegExp(`^/admin/support/tickets/${uuid}(?:/messages)?$`)
const foodPaper = new RegExp(`^/food/admin/documents/${uuid}/(?:file|decision)$`)

/** Pages of Global whose data is kept by the Food module: a message to everyone, the app's pages, the captains. */
function isGlobalFoodPage(at: string, reads: boolean) {
  return (
    at === '/food/admin/notifications' ||
    at.startsWith('/food/admin/notifications/') ||
    at === '/food/admin/live/drivers' ||
    (!reads && at.startsWith('/food/admin/content/'))
  )
}

/** `modules` are the ids of the modules the role opens. */
export function reachOf(modules: string[], { method, path, query }: StaffRequest): Reach {
  // Express does not tell capitals apart and takes a slash at the end, so neither may get past this.
  const at = path.toLowerCase().replace(/\/+$/, '')
  const reads = method === 'GET' || method === 'HEAD'
  const own = (module: unknown) => typeof module === 'string' && modules.includes(module)

  // Who am I, and what may I open: every admin may ask.
  if (reads && (at === '/admin/me' || at === '/admin/staff/me/access')) return 'open'
  if (modules.length === 0) return 'closed'

  const [, module, area] = at.split('/')
  if (area === 'admin' && own(module)) {
    if (module !== 'food') return 'open'
    if (isGlobalFoodPage(at, reads)) return 'closed'
    // The papers of restaurants belong to Food. Those of delivery partners belong to Captain Management.
    if (at === '/food/admin/documents') return query.ownerKind === 'restaurant' ? 'open' : 'closed'
    const paper = foodPaper.exec(at)
    return paper ? { check: 'food-paper', id: paper[1]! } : 'open'
  }

  // A photo for a dish, a product or a banner.
  if (method === 'POST' && at === '/files') return 'open'
  // The business name and address, printed on a bill.
  if (reads && at === '/admin/business-setup') return 'open'

  const services: string[] = servicesOf(modules)
  if (services.length > 0) {
    if (reads && at === '/admin/partners/applications') {
      return typeof query.service === 'string' && services.includes(query.service) ? 'open' : 'closed'
    }
    // The route itself checks what a save changes: see `changesOnlyOwnLists`.
    if (at === '/admin/partners/document-lists') return 'open'
    const asked = application.exec(at)
    if (asked) return { check: 'application', id: asked[1]! }
    const sent = partnerPaper.exec(at)
    if (sent) return { check: 'partner-paper', id: sent[1]! }
  }

  // Support: only what was sent about one of their modules.
  if (reads && (at === '/admin/support/summary' || at === '/admin/support/tickets')) {
    return own(query.module) ? 'open' : 'closed'
  }
  const asked = ticket.exec(at)
  return asked ? { check: 'ticket', id: asked[1]! } : 'closed'
}
