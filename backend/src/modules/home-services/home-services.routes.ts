import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { locationSchema } from '@contracts/accounts'
import * as c from '@contracts/home-services'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import * as bookings from './bookings.service'
import * as catalog from './catalog.service'
import * as desk from './desk.service'
import { slotDays } from './home-services.rules'
import * as partner from './partner.service'
import * as plans from './plans.service'
import * as rewards from './rewards.service'
import * as team from './team.service'
import * as zones from './zones.service'
import { getPaymentModes, isChoiceOn } from '@/core/settings/payment-modes'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const id = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const me = (res: Response) => accountOf(res).id
const staff = (res: Response) => staffOf(res).id
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })

/* ---------- Customer: browsing needs no login ---------- */

/** With ?zone= the prices are those of that zone. */
const zone = (req: Request) => zones.zoneOf(parse(z.object({ zone: z.uuid().nullable().default(null) }), req.query).zone)

async function home(req: Request) {
  const at = await zone(req)
  const [banners, categories, popular] = await Promise.all([
    catalog.banners(true),
    catalog.categories(true),
    catalog.services({ ...catalog.shown, isPopular: true }, 10),
  ])
  return { banners, categories, popular: popular.map((s) => zones.pricedFor(s, at)) }
}

async function categoryPage(req: Request) {
  const categoryId = id(req)
  const at = await zone(req)
  const category = (await catalog.categories(true)).find((row) => row.id === categoryId)
  if (!category) throw ApiError.notFound('Category')
  const banners = (await catalog.banners(true)).filter((banner) => banner.categoryId === categoryId)
  if (category.isComingSoon) return { category, banners, groups: [], services: [] }
  const [groups, services] = await Promise.all([
    catalog.groups(categoryId, true),
    catalog.services({ ...catalog.shown, categoryId }),
  ])
  return { category, banners, groups, services: services.map((s) => zones.pricedFor(s, at)) }
}

async function oneService(req: Request) {
  const [service] = await catalog.services({ ...catalog.shown, id: id(req) })
  if (!service) throw ApiError.notFound('Service')
  return zones.pricedFor(service, await zone(req))
}

const contentKey = (req: Request) => parse(z.object({ key: z.enum(c.hsContentKeys) }), req.params).key

const search = async (req: Request) => {
  const { q } = parse(z.object({ q: z.string().trim().min(2).max(60) }), req.query)
  const [found, at] = await Promise.all([catalog.services({ ...catalog.shown, name: { contains: q, mode: 'insensitive' } }, 30), zone(req)])
  return found.map((s) => zones.pricedFor(s, at))
}

const customerRoutes = Router()
  .get('/home', send((req) => home(req)))
  .get('/categories/:id', send((req) => categoryPage(req)))
  .get('/search', send(search))
  .get('/services/:id', send((req) => oneService(req)))
  .get('/content/:key', send((req) => catalog.content(contentKey(req))))
  .get(
    '/place',
    send(async (req) => {
      const { latitude, longitude, city } = parse(z.object({ latitude: z.coerce.number(), longitude: z.coerce.number(), city: z.string().trim().max(80).default('') }), req.query)
      const { isServed, isComingSoon, isPaused, message, zone } = await zones.placeOf({ latitude, longitude }, city)
      return { isServed, isComingSoon, isPaused, message, zone }
    })
  )
  .get('/plans', send(() => plans.plans(true)))
  /** What the apps may know of the settings. */
  .get('/config', send(async () => settingsForApps()))
  .get(
    '/slots',
    send(async () => {
      const settings = await settingsForApps()
      const { cashEnabled, onlineEnabled } = settings
      return { days: slotDays(settings), cashEnabled, onlineEnabled }
    })
  )
  .use(['/coupons', '/quote', '/bookings', '/rewards', '/notifications', '/my-plan', '/plans/:id/buy', '/vouchers/redeem', '/sos'], requireAccount('customer'))
  .get('/rewards', send((_req, res) => rewards.rewards(me(res))))
  .post('/rewards/referral', send((req, res) => rewards.useReferralCode(me(res), parse(c.hsReferralInputSchema, req.body).code)))
  .get('/notifications', send((_req, res) => rewards.notifications(accountOf(res))))
  .get('/my-plan', send((_req, res) => plans.myPlan(me(res))))
  .post('/plans/:id/buy', send((req, res) => plans.buyPlan(me(res), id(req))))
  .post('/vouchers/redeem', send((req, res) => plans.redeem(me(res), parse(c.hsRedeemSchema, req.body).code)))
  .post('/sos', send((req, res) => desk.sos(accountOf(res), parse(c.hsSosSchema, req.body))))
  .get('/coupons', send(() => catalog.coupons(true)))
  .post('/quote', send((req, res) => bookings.quote(me(res), parse(c.hsCartSchema, req.body))))
  .get('/bookings', send((_req, res) => bookings.list(me(res))))
  .post(
    '/bookings',
    send((req, res) => {
      const key = parse(keySchema, req.headers)['idempotency-key']
      return bookings.book(accountOf(res), parse(c.hsBookSchema, req.body), key)
    }, 201)
  )
  .get('/bookings/:id', send((req, res) => bookings.get(me(res), id(req))))
  .post('/bookings/:id/cancel', send((req, res) => bookings.cancel(me(res), id(req), parse(c.hsCancelSchema, req.body).reason)))
  .post(
    '/bookings/:id/reschedule',
    send((req, res) => bookings.reschedule(me(res), id(req), parse(c.hsRescheduleSchema, req.body).scheduledAt))
  )
  .post('/bookings/:id/extras', send((req, res) => bookings.answerExtras(me(res), id(req), parse(c.hsExtrasAnswerSchema, req.body).accept)))
  .post('/bookings/:id/review', send((req, res) => bookings.review(me(res), id(req), parse(c.hsReviewSchema, req.body))))

/* ---------- The professional, in the Vendor app ---------- */

const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/me', send((_req, res) => partner.me(accountOf(res))))
  .patch('/me', send((req, res) => partner.saveMe(accountOf(res), parse(c.hsMeInputSchema, req.body))))
  .post('/location', send((req, res) => partner.saveLocation(accountOf(res), parse(locationSchema, req.body))))
  .get('/offers', send((_req, res) => partner.offers(accountOf(res))))
  .post('/offers/:id/accept', send((req, res) => partner.accept(accountOf(res), id(req))))
  .post('/offers/:id/refuse', send((req, res) => partner.refuse(accountOf(res), id(req))))
  .get('/jobs', send((_req, res) => partner.jobs(accountOf(res))))
  .get('/jobs/:id', send((req, res) => partner.job(accountOf(res), id(req))))
  .post('/jobs/:id/step', send((req, res) => partner.step(accountOf(res), id(req), parse(c.hsJobStepSchema, req.body))))
  .post('/jobs/:id/extras', send((req, res) => partner.askExtras(accountOf(res), id(req), parse(c.hsJobExtrasSchema, req.body).extras)))
  .post('/jobs/:id/release', send((req, res) => partner.release(accountOf(res), id(req), parse(c.hsCancelSchema, req.body).reason)))
  .get('/earnings', send((_req, res) => partner.earnings(accountOf(res))))
  .post(
    '/withdraw',
    send((req, res) => {
      const { amountPaise, payTo } = parse(c.hsWithdrawSchema, req.body)
      return partner.withdraw(accountOf(res), amountPaise, payTo)
    })
  )

const professional = (res: Response) => partner.worker(accountOf(res))
const partnerTeamRoutes = Router()
  .get('/credits', send(async (_req, res) => team.credits(await professional(res))))
  .post('/packs/:id/buy', send(async (req, res) => team.buyPack(await professional(res), me(res), id(req))))
  .get('/training', send(async (_req, res) => team.training(await professional(res))))
  .post('/training', send(async (req, res) => team.takeTest(await professional(res), parse(c.hsTestSchema, req.body).answers)))
  .get('/leaves', send(async (_req, res) => team.leaves((await professional(res)).id)))
  .post('/leaves', send(async (req, res) => team.askLeave(await professional(res), parse(c.hsLeaveInputSchema, req.body))))
  .get('/workers', send(async (_req, res) => team.workers((await professional(res)).id)))
  .post('/workers', send(async (req, res) => team.saveWorker(await professional(res), parse(c.hsWorkerInputSchema, req.body))))
  .put('/workers/:id', send(async (req, res) => team.saveWorker(await professional(res), parse(c.hsWorkerInputSchema, req.body), id(req))))
  .post('/jobs/:id/worker', send((req, res) => partner.sendWorker(accountOf(res), id(req), parse(c.hsSendWorkerSchema, req.body).workerId)))
  .get('/notices', send((_req, res) => desk.notices('professionals', accountOf(res).createdAt)))
  .post('/sos', send((req, res) => desk.sos(accountOf(res), parse(c.hsSosSchema, req.body))))

/* ---------- Admin panel ---------- */

const statusFilter = z.object({ status: z.enum(c.homeServiceStates).optional() })

/** A box, with the categories inside it. */
const boxSchema = c.hsCategoryInputSchema.omit({ parentId: true }).extend({ categoryIds: z.array(z.uuid()).max(50) })

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/dashboard', send(() => bookings.dashboard()))
  .get('/bookings', send((req) => bookings.adminList(parse(statusFilter, req.query).status)))
  .get('/bookings/:id', send((req) => bookings.adminGet(id(req))))
  .post('/bookings/:id/status', send((req, res) => bookings.adminStatus(staff(res), id(req), parse(c.hsStatusSchema, req.body))))
  .post(
    '/bookings/:id/assign',
    send((req, res) => bookings.assign(staff(res), id(req), parse(c.hsAssignSchema, req.body).professionalId))
  )
  .get('/reviews', send(() => bookings.reviews()))
  .get('/referrals', send(() => rewards.referrals()))
  .get('/categories', send(() => catalog.categories()))
  .post('/categories', send((req, res) => catalog.saveCategory(staff(res), parse(c.hsCategoryInputSchema, req.body)), 201))
  .put('/categories/:id', send((req, res) => catalog.saveCategory(staff(res), parse(c.hsCategoryInputSchema, req.body), id(req))))
  .post('/boxes', send((req, res) => catalog.saveBox(staff(res), parse(boxSchema, req.body)), 201))
  .put('/boxes/:id', send((req, res) => catalog.saveBox(staff(res), parse(boxSchema, req.body), id(req))))
  .delete('/boxes/:id', send((req, res) => catalog.removeBox(staff(res), id(req))))
  .get('/groups', send(() => catalog.groups()))
  .post('/groups', send((req, res) => catalog.saveGroup(staff(res), parse(c.hsGroupInputSchema, req.body)), 201))
  .put('/groups/:id', send((req, res) => catalog.saveGroup(staff(res), parse(c.hsGroupInputSchema, req.body), id(req))))
  .get('/services', send(() => catalog.services()))
  .post('/services', send((req, res) => catalog.saveService(staff(res), parse(c.hsServiceInputSchema, req.body)), 201))
  .put('/services/:id', send((req, res) => catalog.saveService(staff(res), parse(c.hsServiceInputSchema, req.body), id(req))))
  .get('/banners', send(() => catalog.banners()))
  .post('/banners', send((req, res) => catalog.saveBanner(staff(res), parse(c.hsBannerInputSchema, req.body)), 201))
  .put('/banners/:id', send((req, res) => catalog.saveBanner(staff(res), parse(c.hsBannerInputSchema, req.body), id(req))))
  .delete('/banners/:id', send((req, res) => catalog.removeBanner(staff(res), id(req))))
  .get(
    '/professionals',
    send(async () => {
      await partner.addApproved()
      return catalog.professionals()
    })
  )
  .post(
    '/professionals',
    send((req, res) => catalog.saveProfessional(staff(res), parse(c.hsProfessionalInputSchema, req.body)), 201)
  )
  .put(
    '/professionals/:id',
    send((req, res) => catalog.saveProfessional(staff(res), parse(c.hsProfessionalInputSchema, req.body), id(req)))
  )
  .get('/coupons', send(() => catalog.coupons()))
  .post('/coupons', send((req, res) => catalog.saveCoupon(staff(res), parse(c.hsCouponInputSchema, req.body)), 201))
  .put('/coupons/:id', send((req, res) => catalog.saveCoupon(staff(res), parse(c.hsCouponInputSchema, req.body), id(req))))
  .get('/content/:key', send((req) => catalog.content(contentKey(req))))
  .put('/content/:key', send((req, res) => catalog.saveContent(staff(res), contentKey(req), parse(c.hsContentSchema, req.body))))
  .get('/withdrawals', send((_req, res) => partner.withdrawals(staff(res))))
  .post(
    '/withdrawals/:id',
    send((req, res) => {
      const { paid, note } = parse(c.hsWithdrawalAnswerSchema, req.body)
      return partner.answerWithdrawal(staff(res), id(req), paid, note)
    })
  )
  .get('/settings', send(() => catalog.getSettings()))
  .put('/settings', send((req, res) => catalog.saveSettings(staff(res), parse(c.hsSettingsSchema, req.body))))

const adminMoreRoutes = Router()
  .use(requireStaff('admin'))
  .post('/quote', send((req) => desk.quoteFor(parse(c.hsAdminQuoteSchema, req.body))))
  .post('/bookings', send((req, res) => desk.bookFor(staff(res), parse(c.hsAdminBookSchema, req.body), parse(keySchema, req.headers)['idempotency-key']), 201))
  .get('/live', send(() => desk.live()))
  .get('/heat', send((req) => desk.heat(parse(z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }), req.query).days)))
  .get('/alerts', send(() => desk.alerts()))
  .post('/alerts/:id', send((req, res) => desk.resolve(staff(res), id(req), parse(c.hsResolveSchema, req.body).note)))
  .get('/notices', send(() => desk.notices()))
  .post('/notices', send((req, res) => desk.sendNotice(staff(res), parse(c.hsNoticeInputSchema, req.body)), 201))
  .get('/zones', send(() => zones.zones()))
  .post('/zones', send((req, res) => zones.saveZone(staff(res), parse(c.hsZoneInputSchema, req.body)), 201))
  .put('/zones/:id', send((req, res) => zones.saveZone(staff(res), parse(c.hsZoneInputSchema, req.body), id(req))))
  .get('/plans', send(() => plans.plans()))
  .post('/plans', send((req, res) => plans.savePlan(staff(res), parse(c.hsPlanInputSchema, req.body)), 201))
  .put('/plans/:id', send((req, res) => plans.savePlan(staff(res), parse(c.hsPlanInputSchema, req.body), id(req))))
  .get('/plan-buyers', send(() => plans.planBuyers()))
  .get('/vouchers', send(() => plans.vouchers()))
  .post('/vouchers', send((req, res) => plans.saveVoucher(staff(res), parse(c.hsVoucherInputSchema, req.body)), 201))
  .put('/vouchers/:id', send((req, res) => plans.saveVoucher(staff(res), parse(c.hsVoucherInputSchema, req.body), id(req))))
  .get('/packs', send(() => team.packs()))
  .post('/packs', send((req, res) => team.savePack(staff(res), parse(c.hsPackInputSchema, req.body)), 201))
  .put('/packs/:id', send((req, res) => team.savePack(staff(res), parse(c.hsPackInputSchema, req.body), id(req))))
  .post(
    '/professionals/:id/credits',
    send((req, res) => {
      const { amount, title } = parse(c.hsGiveCreditsSchema, req.body)
      return team.giveCredits(staff(res), id(req), amount, title)
    })
  )
  .get('/training', send(() => team.adminTraining()))
  .post('/videos', send((req, res) => team.saveVideo(staff(res), parse(c.hsVideoInputSchema, req.body)), 201))
  .put('/videos/:id', send((req, res) => team.saveVideo(staff(res), parse(c.hsVideoInputSchema, req.body), id(req))))
  .post('/questions', send((req, res) => team.saveQuestion(staff(res), parse(c.hsQuestionInputSchema, req.body)), 201))
  .put('/questions/:id', send((req, res) => team.saveQuestion(staff(res), parse(c.hsQuestionInputSchema, req.body), id(req))))
  .get('/leaves', send(() => team.leaves()))
  .post(
    '/leaves/:id',
    send((req, res) => {
      const { approve, note } = parse(c.hsLeaveAnswerSchema, req.body)
      return team.answerLeave(staff(res), id(req), approve, note)
    })
  )
  .get('/workers', send(() => team.workers()))

/** The settings the apps read, without the ways to pay the admin switched off for every service. */
async function settingsForApps() {
  const [settings, modes] = await Promise.all([catalog.getSettings(), getPaymentModes()])
  return { ...settings, cashEnabled: settings.cashEnabled && modes.cash, onlineEnabled: settings.onlineEnabled && isChoiceOn(modes, 'online') }
}

export const homeServicesRoutes = Router()
  .use('/admin', adminRoutes, adminMoreRoutes)
  .use('/partner', partnerRoutes, partnerTeamRoutes)
  .use(customerRoutes)
