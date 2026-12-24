import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/mobility'
import { recordAudit } from '@/core/audit/audit'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as catalog from './catalog.service'
import * as dispatch from './dispatch.service'
import { listPromos } from './promos.service'
import { quote } from './quote.service'
import { getReferral, useCode } from './referral.service'
import * as rental from './rental.service'
import * as reports from './reports.service'
import * as rides from './rides.service'
import { getSettings, saveSettings } from './settings.service'
import * as support from './support.service'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const idOf = (req: Request) => parse(z.object({ id: z.uuid() }), req.params).id
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })
const reasonOf = (req: Request) => parse(c.cancelRideSchema, req.body ?? {}).reason

/** What customers and drivers both can do. */
const shared = (role: 'customer' | 'driver') =>
  Router()
    .get('/config', send(() => reports.config(role)))
    .get('/rides/:id/messages', send((req, res) => support.messagesOf(idOf(req), accountOf(res))))
    .post(
      '/rides/:id/messages',
      send((req, res) => support.sendMessage(accountOf(res), idOf(req), parse(c.sendMessageSchema, req.body).text), 201)
    )
    .get('/contacts', send((_req, res) => support.listContacts(accountOf(res).id)))
    .post('/contacts', send((req, res) => support.addContact(accountOf(res).id, parse(c.contactInputSchema, req.body)), 201))
    .delete('/contacts/:id', send((req, res) => support.removeContact(accountOf(res).id, idOf(req))))
    .post('/sos', send((req, res) => support.raiseSos(accountOf(res).id, parse(c.raiseSosSchema, req.body ?? {})), 201))
    .get('/tickets', send((_req, res) => support.listTickets(accountOf(res).id)))
    .post('/tickets', send((req, res) => support.openTicket(accountOf(res).id, parse(c.openTicketSchema, req.body)), 201))
    .post(
      '/tickets/:id/messages',
      send((req, res) => {
        const { text } = parse(c.answerTicketSchema, req.body)
        return support.answerTicket({ id: accountOf(res).id, isStaff: false }, idOf(req), { text })
      }, 201)
    )
    .get('/referral', send((_req, res) => getReferral(accountOf(res))))
    .post('/referral', send((req, res) => useCode(accountOf(res), parse(c.useReferralSchema, req.body).code)))

/* ---------- Customer ---------- */

const customer = (res: Response) => rides.customerScope(accountOf(res).id)

const customerRoutes = Router()
  .use(requireAccount('customer'))
  .use(shared('customer'))
  .get('/nearby', send((req) => reports.vehiclesNear(parse(c.nearbySchema, req.query))))
  .get('/goods-types', send(() => catalog.listGoodsTypes(true)))
  .post('/quote', send((req, res) => quote(accountOf(res).id, parse(c.quoteRideSchema, req.body))))
  .post(
    '/rides',
    send((req, res) => {
      const { 'idempotency-key': key } = parse(keySchema, req.headers)
      return rides.book(accountOf(res).id, parse(c.bookRideSchema, req.body), key)
    }, 201)
  )
  .get('/rides', send((req, res) => rides.list(customer(res), parse(c.listRidesSchema, req.query))))
  .get('/rides/current', send((_req, res) => rides.current(customer(res))))
  .get('/rides/:id', send((req, res) => rides.get(customer(res), idOf(req))))
  .post('/rides/:id/cancel', send((req, res) => rides.cancel(customer(res), idOf(req), reasonOf(req))))
  .post(
    '/rides/:id/rating',
    send((req, res) => rides.rate(accountOf(res).id, idOf(req), parse(c.rateRideSchema, req.body)))
  )
  .post(
    '/rides/:id/tip',
    send((req, res) => rides.tip(accountOf(res).id, idOf(req), parse(c.tipRideSchema, req.body).tipPaise))
  )
  .post(
    '/rides/:id/boost',
    send((req, res) => rides.boost(accountOf(res).id, idOf(req), parse(c.boostRideSchema, req.body).boostPaise))
  )
  .get('/rides/:id/alternatives', send((req, res) => rides.alternatives(accountOf(res).id, idOf(req))))
  .post(
    '/rides/:id/switch',
    send((req, res) => rides.switchVehicle(accountOf(res).id, idOf(req), parse(c.switchVehicleSchema, req.body)))
  )
  .post(
    '/rides/:id/bids/:driverId/accept',
    send(async (req, res) => {
      const { driverId } = parse(z.object({ driverId: z.uuid() }), req.params)
      await dispatch.acceptBid(accountOf(res).id, idOf(req), driverId)
      return rides.get(customer(res), idOf(req))
    })
  )
  .get('/rental/choices', send(() => rental.rentalChoices()))
  .get('/rentals', send((_req, res) => rental.listRentals(accountOf(res).id)))
  .post(
    '/rentals',
    send((req, res) => {
      const { 'idempotency-key': key } = parse(keySchema, req.headers)
      return rental.bookRental(accountOf(res).id, parse(c.bookRentalSchema, req.body), key)
    }, 201)
  )
  .get('/rentals/:id', send((req, res) => rental.getRental(idOf(req), accountOf(res).id)))
  .post('/rentals/:id/cancel', send((req, res) => rental.cancelRental(accountOf(res).id, idOf(req), reasonOf(req))))
  .post('/rentals/:id/end', send((req, res) => rental.endRental(accountOf(res).id, idOf(req))))
  .get('/rental/quotes', send((_req, res) => rental.listQuotes(accountOf(res).id)))
  .post('/rental/quotes', send((req, res) => rental.askQuote(accountOf(res).id, parse(c.askQuoteSchema, req.body)), 201))

/* ---------- Driver ---------- */

const driver = (res: Response) => rides.driverScope(accountOf(res).id)

const driverRoutes = Router()
  .use(requireAccount('driver'))
  .use(shared('driver'))
  .get('/offers', send((_req, res) => dispatch.offersFor(accountOf(res).id)))
  .post(
    '/offers/:id/accept',
    send(async (req, res) => {
      await dispatch.accept(accountOf(res).id, idOf(req))
      return rides.get(driver(res), idOf(req))
    })
  )
  .post(
    '/offers/:id/bid',
    send((req, res) => dispatch.bid(accountOf(res).id, idOf(req), parse(c.bidSchema, req.body).extraPaise))
  )
  .post('/offers/:id/refuse', send((req, res) => dispatch.refuse(accountOf(res).id, idOf(req))))
  .get('/rides', send((req, res) => rides.list(driver(res), parse(c.listRidesSchema, req.query))))
  .get('/rides/current', send((_req, res) => rides.current(driver(res))))
  .get('/rides/:id', send((req, res) => rides.get(driver(res), idOf(req))))
  .post(
    '/rides/:id/step',
    send((req, res) => rides.driverStep(accountOf(res).id, idOf(req), parse(c.driverStepSchema, req.body)))
  )
  .post('/rides/:id/cash', send((req, res) => rides.takeCash(accountOf(res).id, idOf(req))))
  .post('/rides/:id/give-back', send((req, res) => dispatch.giveBack(accountOf(res).id, idOf(req), reasonOf(req))))

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id

type Save<T> = (id: string | null, staffId: string, input: T) => Promise<unknown>
/** List, add and change one kind of entry. */
const entries = <T>(list: () => Promise<unknown>, save: Save<T>, schema: z.ZodType<T>) =>
  Router()
    .get('/', send(() => list()))
    .post('/', send((req, res) => save(null, staff(res), parse(schema, req.body)), 201))
    .put('/:id', send((req, res) => save(idOf(req), staff(res), parse(schema, req.body))))

const rentalFilter = z.object({ status: z.enum(c.rentalStates).optional() })
const admin = (res: Response) => rides.adminScope(staff(res))

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .use('/cities', entries(catalog.listCities, catalog.saveCity, c.cityInputSchema))
  .use('/zones', entries(catalog.listZones, catalog.saveZone, c.zoneInputSchema))
  .use('/vehicle-types', entries(catalog.listVehicleTypes, catalog.saveVehicleType, c.vehicleTypeInputSchema))
  .use('/fares', entries(catalog.listFares, catalog.saveFare, c.fareInputSchema))
  .use('/surge-slots', entries(catalog.listSurgeSlots, catalog.saveSurgeSlot, c.surgeSlotInputSchema))
  .use('/goods-types', entries(() => catalog.listGoodsTypes(), catalog.saveGoodsType, c.goodsTypeInputSchema))
  .use('/promos', entries(listPromos, catalog.savePromo, c.promoInputSchema))
  .use('/insurance-plans', entries(() => catalog.listInsurancePlans(), catalog.saveInsurancePlan, c.insurancePlanInputSchema))
  .use('/rental-stores', entries(catalog.listRentalStores, catalog.saveRentalStore, c.rentalStoreInputSchema))
  .use('/rental-vehicles', entries(catalog.listRentalVehicles, catalog.saveRentalVehicle, c.rentalVehicleInputSchema))
  .get('/rentals', send((req) => rental.listRentals(undefined, parse(rentalFilter, req.query).status)))
  .post('/rentals/:id/step', send((req, res) => rental.rentalStep(staff(res), idOf(req), parse(c.rentalStepSchema, req.body))))
  .post('/rentals/:id/cash', send((req, res) => rental.takeRentalCash(staff(res), idOf(req))))
  .get('/rental-quotes', send(() => rental.listQuotes()))
  .post(
    '/rental-quotes/:id',
    send((req, res) => rental.answerQuote(staff(res), idOf(req), parse(c.answerQuoteSchema, req.body)))
  )
  .get('/report', send((req) => reports.report(parse(c.reportRangeSchema, req.query))))
  .get('/drivers', send(() => reports.listDrivers()))
  .get('/passengers', send(() => reports.listPassengers()))
  .get('/reviews', send(() => reports.listReviews()))
  .get('/sos', send(() => support.listSos()))
  .post('/sos/:id', send((req, res) => support.handleSos(staff(res), idOf(req), parse(c.handleSosSchema, req.body))))
  .get('/tickets', send(() => support.listTickets()))
  .post(
    '/tickets/:id/messages',
    send((req, res) => support.answerTicket({ id: staff(res), isStaff: true }, idOf(req), parse(c.answerTicketSchema, req.body)), 201)
  )
  .get(
    '/rides/:id/messages',
    send(async (req, res) => {
      // A private chat, so every look is recorded.
      await recordAudit(staff(res), 'mobility.chat.read', 'order', idOf(req))
      return support.messagesOf(idOf(req), null)
    })
  )
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(parse(c.taxiSettingsSchema, req.body), staff(res))))
  .get('/rides', send((req, res) => rides.list(admin(res), parse(c.listRidesSchema, req.query))))
  .get('/rides/:id', send((req, res) => rides.get(admin(res), idOf(req))))
  .post('/rides/:id/cancel', send((req, res) => rides.cancel(admin(res), idOf(req), reasonOf(req))))

export const mobilityRoutes = Router().use('/admin', adminRoutes).use('/driver', driverRoutes).use(customerRoutes)
