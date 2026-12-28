import { declineSchema } from '@contracts/pet-care/partner'
import * as c from '@contracts/pet-care/training'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import type { PetFeature } from './features'
import { featureRouter, keyOf, me, param, provider, send } from './send'
import * as plans from './training.service'

const customer = featureRouter()
  .get('/training/plans', send((_req, res) => plans.listPlans(me(res))))
  .get('/training/assessments', send((_req, res) => plans.listAssessments(me(res))))
  .get('/training/bookings/:id', send((req, res) => plans.visitOf({ customerId: me(res) }, param(req, 'id'))))
  .get('/training/plans/:id', send((req, res) => plans.getPlan(me(res), param(req, 'id'))))
  /** Buys the lessons. They can be booked once the pack is paid. */
  .post('/training/plans/:id/accept', send((req, res) => plans.accept(accountOf(res), param(req, 'id'), parse(c.acceptPlanSchema, req.body), keyOf(req))))
  .post('/training/plans/:id/decline', send((req, res) => plans.decline(me(res), param(req, 'id'), parse(c.planReasonSchema, req.body).reason)))
  .post('/training/plans/:id/continue', send((req, res) => plans.askToContinue(me(res), param(req, 'id'))))
  .post(
    '/training/plans/:id/homework/:homeworkId/done',
    send((req, res) => plans.tickHomework(me(res), param(req, 'id'), param(req, 'homeworkId'), parse(c.homeworkDoneSchema, req.body).isDone))
  )

const partner = featureRouter()
  .get('/training/plans', send((req) => plans.listForPartner(provider(req))))
  .get('/training/assessments', send((req) => plans.waitingAssessments(provider(req))))
  .get('/training/bookings/:id', send((req) => plans.visitOf({ providerId: provider(req) }, param(req, 'id'))))
  .get('/training/bookings/:id/trials', send((req, res) => plans.trialsForBooking(me(res), provider(req), param(req, 'id'))))
  .post('/training/plans', send((req) => plans.writePlan(provider(req), parse(c.writePlanSchema, req.body)), 201))
  .get('/training/plans/:id', send((req) => plans.getForPartner(provider(req), param(req, 'id'))))
  .put('/training/plans/:id', send((req) => plans.changePlan(provider(req), param(req, 'id'), parse(c.changePlanSchema, req.body))))
  .get('/training/plans/:id/trials', send((req, res) => plans.trialsForPlan(me(res), provider(req), param(req, 'id'))))
  .post('/training/plans/:id/withdraw', send((req) => plans.withdraw(provider(req), param(req, 'id'), parse(declineSchema, req.body).reason)))
  .put('/training/plans/:id/skills', send((req) => plans.saveSkills(provider(req), param(req, 'id'), parse(c.skillsSchema, req.body))))
  .post('/training/plans/:id/homework', send((req) => plans.addHomework(provider(req), param(req, 'id'), parse(c.homeworkInputSchema, req.body)), 201))
  .put(
    '/training/plans/:id/homework/:homeworkId',
    send((req) => plans.changeHomework(provider(req), param(req, 'id'), param(req, 'homeworkId'), parse(c.homeworkInputSchema, req.body)))
  )
  .delete('/training/plans/:id/homework/:homeworkId', send((req) => plans.removeHomework(provider(req), param(req, 'id'), param(req, 'homeworkId'))))
  .put(
    '/training/plans/:id/lessons/:bookingId',
    send((req) => plans.markOwner(provider(req), param(req, 'id'), param(req, 'bookingId'), parse(c.ownerCameSchema, req.body).ownerCame))
  )
  .post('/training/plans/:id/finish', send((req) => plans.finishPlan(provider(req), param(req, 'id'), parse(c.finalSummarySchema, req.body).summary)))

const admin = featureRouter()
  .get('/training/plans', send(() => plans.listForAdmin()))
  .get('/training/paused', send(() => plans.pausedTrainers()))

/** Lessons are normal bookings and a plan is paid as a pack, so there is no order of its own here. */
export const training: PetFeature = {
  id: 'training',
  customer,
  partner,
  admin,
  going: plans.going,
  work: plans.work,
  alerts: async () => [
    { feature: 'training', title: 'Paused trainers', helper: 'Hidden until you have looked at the report', value: await plans.countPaused(), page: 'training', isUrgent: true },
  ],
  keepLimits: plans.closeUnanswered,
}
