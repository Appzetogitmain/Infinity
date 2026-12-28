import { coverSchema, decideCoverSchema, leadNumber, leadStatusSchema, previewQuerySchema, sendReferralSchema, type LeadState } from '@contracts/pet-care/insurance'
import { speciesNames, type Species } from '@contracts/pet-care'
import type { Going, PartnerItem } from '@contracts/pet-care/features'
import { db } from '@/config/database'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import { plusMinutes } from './days'
import type { PetFeature } from './features'
import * as service from './insurance.service'
import { featureRouter, me, param, provider, send, staff } from './send'

const customer = featureRouter()
  .get('/insurance-partners', send(() => service.listInsurers()))
  .get('/insurance-partners/:id', send((req) => service.getInsurer(param(req, 'id'))))
  /** What would be shared for this pet, with the words of the consent. */
  .get('/insurance-partners/:id/preview', send((req, res) => service.preview(accountOf(res), param(req, 'id'), parse(previewQuerySchema, req.query).petId)))
  .get('/insurance-referrals', send((_req, res) => service.listReferrals(me(res))))
  .post('/insurance-referrals', send((req, res) => service.sendReferral(accountOf(res), parse(sendReferralSchema, req.body)), 201))
  .get('/insurance-referrals/:id', send((req, res) => service.getReferral(me(res), param(req, 'id'))))
  .post('/insurance-referrals/:id/withdraw', send((req, res) => service.withdraw(me(res), param(req, 'id'))))

const partner = featureRouter()
  .get('/insurance-page', send((req) => service.getPage(provider(req))))
  .put('/insurance-page', send((req) => service.sendPage(provider(req), parse(coverSchema, req.body))))
  .get('/insurance-leads', send((req) => service.listLeads(provider(req))))
  .get('/insurance-leads/:id', send((req) => service.getLead(provider(req), param(req, 'id'))))
  .post('/insurance-leads/:id/status', send((req) => service.setLeadStatus(provider(req), param(req, 'id'), parse(leadStatusSchema, req.body).status)))
  .post('/insurance-leads/:id/deleted', send((req) => service.confirmDeleted(provider(req), param(req, 'id'))))

const admin = featureRouter()
  .get('/insurance-pages', send(() => service.listPages()))
  .post('/insurance-pages/:id/decision', send((req, res) => service.decidePage(staff(res), param(req, 'id'), parse(decideCoverSchema, req.body))))
  .get('/insurance-referrals', send(() => service.listForAdmin()))

const words: Record<LeadState, Pick<Going, 'label' | 'tone'>> = {
  sent: { label: 'Sent', tone: 'live' }, received: { label: 'Received', tone: 'live' }, contacted: { label: 'Contacted', tone: 'live' }, closed: { label: 'Closed', tone: 'done' },
  withdrawn: { label: 'Withdrawn', tone: 'off' },
}
const tasks: Partial<Record<LeadState, Pick<PartnerItem, 'label' | 'tone'>>> = {
  sent: { label: 'New', tone: 'warning' }, received: { label: 'Received', tone: 'info' }, contacted: { label: 'Contacted', tone: 'info' },
}
/** A partner who has not deleted a withdrawn lead by then is called by our team. */
const DELETE_DAYS = 7

export const insurance: PetFeature = {
  id: 'insurance',
  customer,
  partner,
  admin,
  going: async (customerId) => {
    const rows = await db.petInsuranceReferral.findMany({ where: { customerId }, include: { pet: true, provider: { include: { insurancePage: true } } }, orderBy: { createdAt: 'desc' }, take: 100 })
    return rows.map(({ id, status, pet, provider, createdAt }) => ({
      feature: 'insurance', id, title: `Insurance contact for ${pet.name}`, line: service.shownName(provider), ...words[status as LeadState], at: createdAt.toISOString(),
      isCurrent: ['sent', 'received', 'contacted'].includes(status), ask: '',
    }))
  },
  work: async (providerId) => {
    const some = (where: object) => db.petInsuranceReferral.findMany({ where: { providerId, ...where }, orderBy: { createdAt: 'asc' }, take: 100 })
    const [open, withdrawn] = await Promise.all([some({ status: { in: ['sent', 'received', 'contacted'] } }), some({ status: 'withdrawn', partnerDeletedAt: null })])
    return [
      ...open.map((row): PartnerItem => ({
        feature: 'insurance', id: row.id, title: `Contact ${row.ownerName || 'a pet owner'}`, line: `${row.petName}, ${speciesNames[row.species as Species]}`, ...tasks[row.status as LeadState]!,
        at: row.createdAt.toISOString(), needsAnswer: row.status === 'sent', isToday: row.status === 'sent',
      })),
      ...withdrawn.map((row): PartnerItem => ({
        feature: 'insurance', id: row.id, title: 'Delete this lead', line: `Lead ${leadNumber(row.id)}: the owner withdrew the consent`, label: 'Withdrawn', tone: 'danger',
        at: row.createdAt.toISOString(), needsAnswer: false, isToday: true,
      })),
    ]
  },
  alerts: async () => {
    const [waiting, notDeleted] = await Promise.all([
      service.countWaiting(),
      db.petInsuranceReferral.count({ where: { status: 'withdrawn', partnerDeletedAt: null, withdrawnAt: { lt: plusMinutes(new Date(), -DELETE_DAYS * 24 * 60) } } }),
    ])
    return [
      { feature: 'insurance', title: 'Insurance texts', helper: 'A text or a new name waits to be read', value: waiting, page: 'insurance', isUrgent: false },
      { feature: 'insurance', title: 'Leads to delete', helper: `Withdrawn over ${DELETE_DAYS} days ago`, value: notDeleted, page: 'insurance', isUrgent: true },
    ]
  },
  keepLimits: service.deleteOldLeads,
}
