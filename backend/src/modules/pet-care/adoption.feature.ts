import * as a from '@contracts/pet-care/adoption'
import type { Going, PartnerItem } from '@contracts/pet-care/features'
import { db } from '@/config/database'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import * as after from './adoption.after'
import * as applications from './adoption.applications'
import * as listings from './adoption.listings'
import { animalOf, applicationParts, isFollowUpDue, isFollowUpLate, isOpenState, isStuck, stateOf, type ApplicationRow } from './adoption.view'
import { momentOf, plusMinutes, today } from './days'
import type { PetFeature } from './features'
import { featureRouter, keyOf, me, param, provider, send, staff } from './send'

/** Adoption (M08-F10): animals of checked shelters, the application, the handover, and how it goes after it. */

const customer = featureRouter()
  .get('/adoption/animals', send((req, res) => listings.browse(me(res), parse(a.browseAdoptionSchema, req.query))))
  .get('/adoption/animals/:id', send((req, res) => listings.getPublic(me(res), param(req, 'id'))))
  .post('/adoption/animals/:id/report', send((req, res) => listings.report(me(res), param(req, 'id'), parse(a.reportListingSchema, req.body)), 201))
  .post('/adoption/animals/:id/applications', send((req, res) => applications.apply(accountOf(res), param(req, 'id'), parse(a.applyToAdoptSchema, req.body), keyOf(req)), 201))
  .get('/adoption/applications', send((_req, res) => applications.listApplications({ customerId: me(res) })))
  .get('/adoption/applications/:id', send((req, res) => applications.getApplication(param(req, 'id'), { customerId: me(res) })))
  .post('/adoption/applications/:id/withdraw', send((req, res) => applications.withdraw(me(res), param(req, 'id'), parse(a.withdrawSchema, req.body).reason)))
  .post(
    '/adoption/applications/:id/questions/:questionId',
    send((req, res) => applications.answerQuestion(me(res), param(req, 'id'), param(req, 'questionId'), parse(a.answerQuestionSchema, req.body).answer))
  )
  .post('/adoption/applications/:id/meeting', send((req, res) => applications.answerMeeting(me(res), param(req, 'id'), parse(a.answerMeetingSchema, req.body))))
  .post('/adoption/applications/:id/sign', send((req, res) => applications.sign(me(res), param(req, 'id'), parse(a.signAgreementSchema, req.body))))
  .post('/adoption/applications/:id/follow-ups/:followUpId', send((req, res) => after.sendFollowUp(me(res), param(req, 'id'), param(req, 'followUpId'), parse(a.sendFollowUpSchema, req.body))))
  .post('/adoption/applications/:id/return', send((req, res) => after.askReturn(me(res), param(req, 'id'), parse(a.askReturnSchema, req.body).reason)))
  .post('/adoption/applications/:id/stay', send((req, res) => after.stay(me(res), param(req, 'id'))))

const partner = featureRouter()
  .get('/adoption/listings', send((req) => listings.listOwned(provider(req))))
  .post('/adoption/listings', send((req, res) => listings.save(provider(req), me(res), null, parse(a.adoptionAnimalInputSchema, req.body)), 201))
  .get('/adoption/listings/:id', send((req) => listings.getOwned(provider(req), param(req, 'id'))))
  .put('/adoption/listings/:id', send((req, res) => listings.save(provider(req), me(res), param(req, 'id'), parse(a.adoptionAnimalInputSchema, req.body))))
  .post('/adoption/listings/:id/switch', send((req, res) => listings.switchTo(provider(req), me(res), param(req, 'id'), parse(a.listingSwitchSchema, req.body).to)))
  .get('/adoption/applications', send((req) => applications.listApplications({ providerId: provider(req) }, parse(a.listApplicationsSchema, req.query).listingId)))
  .get('/adoption/applications/:id', send((req) => applications.getApplication(param(req, 'id'), { providerId: provider(req) })))
  .post('/adoption/applications/:id/screen', send((req, res) => applications.screen(provider(req), me(res), param(req, 'id'))))
  .post('/adoption/applications/:id/reject', send((req, res) => applications.reject(provider(req), me(res), param(req, 'id'), parse(a.rejectApplicationSchema, req.body).reason)))
  .post('/adoption/applications/:id/questions', send((req) => applications.askQuestion(provider(req), param(req, 'id'), parse(a.askQuestionSchema, req.body).question)))
  .post('/adoption/applications/:id/meeting', send((req, res) => applications.planMeeting(provider(req), me(res), param(req, 'id'), parse(a.planMeetingSchema, req.body))))
  .post('/adoption/applications/:id/approve', send((req, res) => applications.approve(provider(req), me(res), param(req, 'id'), parse(a.approveApplicationSchema, req.body).agreement)))
  .post('/adoption/applications/:id/hand-over', send((req, res) => applications.handOver(provider(req), me(res), param(req, 'id'), parse(a.handOverSchema, req.body).code)))
  .post('/adoption/applications/:id/follow-ups/:followUpId', send((req) => after.answerFollowUp(provider(req), param(req, 'id'), param(req, 'followUpId'), parse(a.answerFollowUpSchema, req.body).answer)))
  .post('/adoption/applications/:id/return-day', send((req) => after.planReturn(provider(req), param(req, 'id'), parse(a.planReturnSchema, req.body))))
  .post('/adoption/applications/:id/returned', send((req, res) => after.recordReturn(provider(req), me(res), param(req, 'id'), parse(a.recordReturnSchema, req.body).note)))

const admin = featureRouter()
  .get('/adoption/reviews', send(() => listings.reviews()))
  .get('/adoption/listings', send((req) => listings.listForAdmin(parse(a.adminListingsQuerySchema, req.query).status)))
  .post('/adoption/listings/:id/decision', send((req, res) => listings.decide(staff(res), param(req, 'id'), parse(a.decideListingSchema, req.body))))
  .get('/adoption/applications', send((req) => applications.listApplicationsForAdmin(parse(a.adminApplicationsQuerySchema, req.query).status)))
  .post('/adoption/applications/:id/end', send((req, res) => applications.endForAdmin(staff(res), param(req, 'id'), parse(a.endApplicationSchema, req.body).reason)))
  .get('/adoption/reports', send(() => listings.reports()))
  .post('/adoption/listings/:id/reports', send((req, res) => listings.decideReports(staff(res), param(req, 'id'), parse(a.decideReportsSchema, req.body))))

/* ---------- The first pages ---------- */

const shortDay = (at: Date) => at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
const isToday = (at: Date | null) => at !== null && at >= momentOf(today(), '00:00') && at < momentOf(today(), '24:00')
/** A question nobody answered yet. */
const unanswered = (row: ApplicationRow) => ['screening', 'meeting'].includes(row.status) && row.questions.some((one) => !one.answeredAt)

function goingOf(row: ApplicationRow): Going {
  const { name } = animalOf(row.listing.live!)
  const status = stateOf(row)
  const due = row.followUps.find((one) => isFollowUpDue(row, one))
  const isReturning = row.returnAskedAt !== null && !row.returnedAt
  const labels: Record<a.ApplicationState, string> = {
    submitted: 'Waiting for the shelter', screening: 'The shelter checks it', meeting: 'Meeting planned', approved: row.signedAt ? 'Signed' : 'Approved', adopted: 'Adopted', rejected: 'Not possible', withdrawn: 'Withdrawn',
  }
  const ask =
    unanswered(row) ? 'The shelter asks you something'
    : status === 'meeting' && row.meetingAnswer === 'waiting' ? 'Can you come to the meeting?'
    : status === 'approved' ? (row.signedAt ? `Bring ${name} home` : `Sign the agreement by ${shortDay(row.signBy!)}`)
    : due ? `Send photos of ${name}` : ''
  return {
    feature: 'adoption', id: row.id, title: status === 'adopted' ? `${name} is adopted` : `Adopting ${name}`, line: row.listing.provider.name,
    label: row.returnedAt ? 'Back at the shelter' : isReturning ? 'Goes back to the shelter' : labels[status], ask, isCurrent: isOpenState(status) || isReturning || due !== undefined,
    at: (due?.dueOn ?? (status === 'meeting' ? row.meetingAt : null) ?? row.createdAt).toISOString(),
    tone: status === 'adopted' && !row.returnAskedAt ? 'done' : ['rejected', 'withdrawn'].includes(status) || row.returnedAt ? 'off' : 'live',
  }
}

type Shown = Pick<PartnerItem, 'label' | 'tone'> & Partial<Pick<PartnerItem, 'needsAnswer' | 'isToday'>> & { at?: Date | null }
/** What the shelter has to do for it now. Null: nothing. */
function todoOf(row: ApplicationRow): Shown | null {
  if (row.status === 'submitted') return { label: row.answerBy < new Date() ? 'Answer is late' : 'New application', tone: 'warning', needsAnswer: true, isToday: true }
  if (row.status === 'screening') return unanswered(row) ? { label: 'Waits for answers', tone: 'info' } : { label: 'Check the answers', tone: 'info', isToday: true }
  if (row.status === 'meeting') {
    if (row.meetingAnswer === 'other_time') return { label: 'Asks for another time', tone: 'warning', isToday: true }
    return { label: isToday(row.meetingAt) ? 'Meeting today' : row.meetingAt! < new Date() ? 'Decide after the meeting' : 'Meeting planned', tone: 'info', isToday: row.meetingAt! < momentOf(today(), '24:00'), at: row.meetingAt }
  }
  if (row.status === 'approved') return row.signedAt ? { label: 'Signed: hand over', tone: 'success', isToday: true } : { label: 'Waits for the signature', tone: 'info' }
  if (row.returnedAt) return null
  if (row.returnAskedAt) {
    return row.returnDay ? { label: 'Comes back', tone: 'warning', isToday: row.returnDay < momentOf(today(), '24:00'), at: row.returnDay } : { label: 'Wants to give it back', tone: 'danger', needsAnswer: true, isToday: true, at: row.returnAskedAt }
  }
  const sent = row.followUps.find((one) => one.sentAt && !one.answeredAt)
  if (sent) return { label: 'Photos came in', tone: 'info', isToday: true, at: sent.sentAt }
  const late = row.followUps.find((one) => isFollowUpLate(row, one))
  return late ? { label: 'Follow-up is late', tone: 'danger', isToday: true, at: late.dueOn } : null
}

const goingFor = async (customerId: string) =>
  (await db.petAdoptionApplication.findMany({ where: { customerId }, include: applicationParts, orderBy: { createdAt: 'desc' }, take: 100 })).map(goingOf)

async function workFor(providerId: string): Promise<PartnerItem[]> {
  // The last follow-up is due after 3 months. Older adoptions only matter when the animal comes back.
  const recent = plusMinutes(new Date(), -200 * 24 * 60)
  const rows = await db.petAdoptionApplication.findMany({
    where: { providerId, OR: [{ status: { in: [...a.openApplicationStates] } }, { status: 'adopted', returnedAt: null, OR: [{ adoptedAt: { gte: recent } }, { returnAskedAt: { not: null } }] }] },
    include: applicationParts, orderBy: { createdAt: 'asc' }, take: 300,
  })
  return rows.flatMap((row) => {
    const todo = todoOf(row)
    if (!todo) return []
    const { at, ...shown } = todo
    return [{ needsAnswer: false, isToday: false, ...shown, feature: 'adoption' as const, id: row.id, title: `Adoption of ${animalOf(row.listing.live!).name}`, line: row.fullName, at: (at ?? row.createdAt).toISOString() }]
  })
}

async function alertsForTeam() {
  const [versions, reported, open] = await Promise.all([
    db.petAdoptionVersion.findMany({ where: { state: 'review' }, take: 1000 }),
    db.petAdoptionReport.findMany({ where: { closedAt: null }, take: 1000 }),
    db.petAdoptionApplication.findMany({ where: { OR: [{ status: { in: ['submitted', 'approved'] } }, { status: 'adopted', returnAskedAt: { not: null }, returnedAt: null }] }, take: 1000 }),
  ])
  const one = { feature: 'adoption' as const, page: 'adoption' }
  return [
    { ...one, title: 'Adoption listings to review', helper: 'Customers see them after you approve', value: versions.length, isUrgent: false },
    { ...one, title: 'Adoption fraud checks', helper: 'The same photo is in another listing', value: versions.filter(({ hasPhotoMatch }) => hasPhotoMatch).length, isUrgent: true },
    { ...one, title: 'Reported animals', helper: 'Customers say that something is wrong', value: new Set(reported.map(({ listingId }) => listingId)).size, isUrgent: true },
    { ...one, title: 'Adoptions that wait too long', helper: 'Call the shelter', value: open.filter((row) => isStuck(row)).length, isUrgent: true },
  ]
}

export const adoption: PetFeature = { id: 'adoption', customer, partner, admin, going: goingFor, work: workFor, alerts: alertsForTeam, keepLimits: applications.keepAdoptionLimits }
