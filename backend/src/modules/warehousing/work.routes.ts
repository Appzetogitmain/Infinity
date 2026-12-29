import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { giveReasonSchema, moreUnitsSchema, accessSchema, reportInputSchema, visitSchema } from '@contracts/warehousing'
import * as w from '@contracts/warehousing/work'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import * as cold from './cold.service'
import { send } from './common'
import * as contracts from './contracts.service'
import * as counts from './counts.service'
import * as jobs from './jobs.service'
import * as loads from './loads.service'
import * as returns from './returns.service'
import * as shelves from './shelves.service'
import { needs, roleOf } from './staff.service'
import { sellerOf } from './warehouses.service'

/** Returns, counts, loads, packing jobs, cold rooms, shelves and rented space. Used inside the routes of warehousing.routes.ts. */

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const wid = (req: Request) => parse(z.object({ warehouseId: z.uuid() }), req.params).warehouseId
const at = (req: Request) => ({ warehouseId: wid(req) })
const me = (res: Response) => accountOf(res).id
const reason = (req: Request) => parse(giveReasonSchema, req.body).reason
const viewer = (res: Response): counts.Viewer => ({ id: me(res), isManager: ['owner', 'manager'].includes(roleOf(res)) })
const sid = async (res: Response) => (await sellerOf(me(res))).id
const own = async (res: Response) => ({ sellerId: await sid(res) })

export const sellerWorkRoutes = Router()
  .post('/contracts/:id/more', send(async (req, res) => contracts.addUnits(await sid(res), me(res), id(req), parse(moreUnitsSchema, req.body).units)))
  .post('/contracts/:id/visit', send(async (req, res) => contracts.visit(await own(res), id(req), parse(visitSchema, req.body).at)))
  .put('/contracts/:id/people', send(async (req, res) => contracts.setPeople(await sid(res), me(res), id(req), parse(accessSchema, req.body).people)))
  .get('/returns', send(async (_req, res) => returns.forSeller(await sid(res))))
  .put('/returns/rule', send(async (req, res) => returns.setRule(await sid(res), parse(w.returnRuleSchema, req.body).rule)))
  .post('/returns/:id/decide', send(async (req, res) => returns.decide(await sid(res), id(req), parse(w.decideSchema, req.body).decision)))
  .get('/counts', send(async (_req, res) => counts.results(await sid(res))))
  .get('/people', send(async (_req, res) => loads.people(await sid(res))))
  .post('/people', send(async (req, res) => loads.addPerson(await sid(res), parse(w.personInputSchema, req.body)), 201))
  .post('/people/:id/remove', send(async (req, res) => loads.removePerson(await sid(res), id(req))))
  .get('/loads', send(async (_req, res) => loads.list(await own(res))))
  .post('/loads/transfer', send(async (req, res) => loads.transfer(await sid(res), me(res), parse(w.transferInputSchema, req.body)), 201))
  .post('/loads/release', send(async (req, res) => loads.release(await sid(res), me(res), parse(w.releaseInputSchema, req.body)), 201))
  .get('/loads/:id', send(async (req, res) => loads.get(await own(res), id(req))))
  .post('/loads/:id/cancel', send(async (req, res) => loads.cancel(await own(res), me(res), id(req), reason(req))))
  .get('/jobs', send(async (_req, res) => jobs.list(await own(res))))
  .post('/jobs', send(async (req, res) => jobs.request(await sid(res), me(res), parse(w.jobInputSchema, req.body)), 201))
  .post('/jobs/:id/answer', send(async (req, res) => jobs.answer(await sid(res), me(res), id(req), parse(w.sampleAnswerSchema, req.body))))
  .post('/jobs/:id/stop', send(async (req, res) => jobs.stop(await own(res), me(res), id(req), reason(req))))
  .get('/cold-rooms', send(async (_req, res) => cold.rooms(await own(res))))

export const warehouseWorkRoutes = Router({ mergeParams: true })
  // Rented space
  .post('/contracts/:id/visit', needs('manage'), send((req) => contracts.visit(at(req), id(req), parse(visitSchema, req.body).at)))
  .post('/contracts/:id/report', needs('manage'), send((req, res) => contracts.report(wid(req), me(res), id(req), parse(reportInputSchema, req.body))))
  // Returns
  .get('/returns', needs('floor'), send((req) => returns.list(at(req))))
  .post('/orders/:id/grade', needs('floor'), send((req, res) => returns.grade(wid(req), me(res), id(req), parse(w.gradeSchema, req.body))))
  .post('/returns/unknown', needs('floor'), send((req, res) => returns.addUnknown(wid(req), me(res), parse(w.unknownParcelSchema, req.body)), 201))
  .post('/returns/:id/close-case', needs('manage'), send((req, res) => returns.closeCase(wid(req), me(res), id(req), parse(w.closeCaseSchema, req.body))))
  .post('/returns/:id/finish', needs('floor'), send((req, res) => returns.finish(wid(req), me(res), id(req))))
  // Stock counts
  .get('/counts', needs('floor'), send((req, res) => counts.list(wid(req), viewer(res))))
  .post('/counts', needs('manage'), send((req, res) => counts.plan(wid(req), viewer(res), parse(w.countPlanSchema, req.body)), 201))
  .get('/counts/:id', needs('floor'), send((req, res) => counts.get(wid(req), viewer(res), id(req))))
  .post('/counts/:id/enter', needs('floor'), send((req, res) => counts.enter(wid(req), viewer(res), id(req), parse(w.countedSchema, req.body))))
  .post('/counts/:id/decide', needs('manage'), send((req, res) => counts.decide(wid(req), viewer(res), id(req), parse(w.countDecisionSchema, req.body))))
  // Transfers and releases
  .get('/loads', needs('floor'), send((req) => loads.list(at(req))))
  .get('/loads/:id', needs('floor'), send((req) => loads.get(at(req), id(req))))
  .post('/loads/:id/cancel', needs('manage'), send((req, res) => loads.cancel(at(req), me(res), id(req), reason(req))))
  .post('/loads/:id/start', needs('floor'), send((req, res) => loads.start(wid(req), me(res), id(req), parse(w.startLoadSchema, req.body))))
  .post('/loads/:id/scan', needs('floor'), send((req, res) => loads.load(wid(req), me(res), id(req), parse(w.loadScanSchema, req.body))))
  .post('/loads/:id/leave', needs('floor'), send((req, res) => loads.leave(wid(req), me(res), id(req), parse(w.leaveSchema, req.body))))
  .post('/loads/:id/arrive', needs('floor'), send((req, res) => loads.arrive(wid(req), me(res), id(req), parse(w.arriveSchema, req.body))))
  .post('/loads/:id/unload', needs('floor'), send((req, res) => loads.unload(wid(req), me(res), id(req), parse(w.unloadSchema, req.body))))
  .post('/loads/:id/put-back', needs('floor'), send((req, res) => loads.putBack(wid(req), me(res), id(req), parse(w.loadReturnSchema, req.body))))
  // Packing jobs
  .get('/jobs', needs('floor'), send((req) => jobs.list(at(req))))
  .post('/jobs/:id/sample', needs('manage'), send((req) => jobs.sample(wid(req), id(req), parse(w.sampleSchema, req.body))))
  .post('/jobs/:id/work', needs('floor'), send((req, res) => jobs.work(wid(req), me(res), id(req), parse(w.jobWorkSchema, req.body))))
  .post('/jobs/:id/stop', needs('manage'), send((req, res) => jobs.stop(at(req), me(res), id(req), reason(req))))
  // Cold rooms
  .get('/cold-rooms', needs('view'), send((req) => cold.rooms(at(req))))
  .post('/cold-rooms/:id/readings', needs('floor'), send((req, res) => cold.readByHand(wid(req), me(res), id(req), parse(w.readingInputSchema, req.body).tenths)))
  .post('/cold-rooms/:id/key', needs('manage'), send((req, res) => cold.makeKey(wid(req), me(res), id(req))))
  .post('/alarms/:id/accept', needs('floor'), send((req, res) => cold.accept(wid(req), me(res), id(req))))
  .post('/alarms/:id/close', needs('manage'), send((req, res) => cold.close(wid(req), me(res), id(req), parse(w.alarmCloseSchema, req.body))))
  // Shelves
  .get('/shelves', needs('floor'), send((req) => shelves.list(wid(req))))
  .post('/shelves', needs('manage'), send((req) => shelves.save(wid(req), parse(w.shelfInputSchema, req.body)), 201))
  .post('/shelves/:id/remove', needs('manage'), send((req) => shelves.remove(wid(req), id(req))))

/** A thermometer that reports by itself. It has a key of its own room and nothing else. */
export const sensorRoutes = Router().post('/readings', send(async (req) => {
  await cold.readBySensor(req.get('x-sensor-key') ?? '', parse(w.readingInputSchema, req.body).tenths)
}))
