import path from 'node:path'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import * as c from '@contracts/warehousing'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { saveFile } from '@/core/media/files'
import { uploadSingle } from '@/middleware/upload'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import { send } from './common'
import * as contracts from './contracts.service'
import * as floor from './floor.service'
import * as inbound from './inbound.service'
import * as invoices from './invoices.service'
import * as orders from './orders.service'
import * as staff from './staff.service'
import { isOpen, knowsWarehouse, needs, roleOf } from './staff.service'
import * as stock from './stock.service'
import * as warehouses from './warehouses.service'
import { sellerWorkRoutes, sensorRoutes, warehouseWorkRoutes } from './work.routes'

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const id = (req: Request) => param(req, 'id')
const wid = (req: Request) => param(req, 'warehouseId')
const at = (req: Request) => ({ warehouseId: wid(req) })
const me = (res: Response) => accountOf(res).id
const key = (req: Request) => parse(z.object({ 'idempotency-key': z.string().min(8).max(100) }), req.headers)['idempotency-key']
const reason = (req: Request) => parse(c.giveReasonSchema, req.body).reason
const statusQuery = (req: Request) => parse(z.object({ status: z.enum(c.orderStates).optional() }), req.query).status

/* ---------- The seller: every answer is limited to their own goods ---------- */

const seller = (res: Response) => warehouses.sellerOf(me(res))
const own = async (res: Response) => ({ sellerId: (await seller(res)).id })
const sellerRoutes = Router()
  .get('/spaces', send(() => warehouses.spaces()))
  .get('/contracts', send(async (_req, res) => contracts.list(await own(res))))
  .post('/contracts', send(async (req, res) => contracts.enquire(await seller(res), parse(c.enquiryInputSchema, req.body), key(req)), 201))
  .get('/contracts/:id', send(async (req, res) => contracts.get(await own(res), id(req))))
  .get('/contracts/:id/usage', send(async (req, res) => contracts.usage(await own(res), id(req))))
  .post('/contracts/:id/accept', send(async (req, res) => contracts.accept((await own(res)).sellerId, me(res), id(req), parse(c.acceptQuoteSchema, req.body).expectedDepositPaise)))
  .post('/contracts/:id/decline', send(async (req, res) => contracts.decline(await own(res), me(res), id(req), reason(req))))
  .post('/contracts/:id/notice', send(async (req, res) => contracts.giveNotice(await own(res), me(res), id(req), reason(req))))
  .get('/invoices', send(async (_req, res) => invoices.list(await own(res))))
  .get('/invoices/:id', send(async (req, res) => invoices.get(await own(res), id(req))))
  .get('/products', send(async (_req, res) => stock.products((await own(res)).sellerId)))
  .post('/products', send(async (req, res) => stock.saveProduct((await own(res)).sellerId, null, parse(c.productInputSchema, req.body)), 201))
  .put('/products/:id', send(async (req, res) => stock.saveProduct((await own(res)).sellerId, id(req), parse(c.productInputSchema, req.body))))
  .get('/stock', send(async (_req, res) => stock.stock(await own(res))))
  .get('/movements', send(async (_req, res) => stock.movements(await own(res))))
  .get('/inbounds', send(async (_req, res) => inbound.list(await own(res))))
  .post('/inbounds', send(async (req, res) => inbound.plan(await seller(res), parse(c.inboundInputSchema, req.body), key(req)), 201))
  .get('/inbounds/:id', send(async (req, res) => inbound.get(await own(res), id(req))))
  .post('/inbounds/:id/cancel', send(async (req, res) => inbound.cancel((await own(res)).sellerId, me(res), id(req), reason(req))))
  .post('/inbounds/:id/answer', send(async (req, res) => {
    const { answer, note } = parse(c.answerDifferenceSchema, req.body)
    return inbound.answer((await own(res)).sellerId, me(res), id(req), answer === 'accept', note)
  }))
  .get('/orders', send(async (req, res) => orders.list(await own(res), statusQuery(req))))
  .post('/orders', send(async (req, res) => orders.create(await seller(res), parse(c.orderInputSchema, req.body)), 201))
  .post('/orders/import', send(async (req, res) => {
    const { channel, csv } = parse(c.importInputSchema, req.body)
    return orders.importOrders(await seller(res), channel, csv)
  }))
  .get('/orders/:id', send(async (req, res) => orders.get(await own(res), id(req))))
  .put('/orders/:id/address', send(async (req, res) => orders.changeAddress((await own(res)).sellerId, id(req), parse(c.shipToSchema, req.body))))
  .post('/orders/:id/cancel', send(async (req, res) => orders.cancel(await own(res), me(res), id(req), reason(req))))
  .post('/orders/:id/allocate', send(async (req, res) => orders.tryAgain(await own(res), me(res), id(req))))
  .use(sellerWorkRoutes)

/* ---------- The warehouse: every route says what the role must allow ---------- */

const warehouseRoutes = Router({ mergeParams: true })
  .use(knowsWarehouse)
  .put('/', needs('own'), send((req, res) => warehouses.update(wid(req), roleOf(res), parse(c.warehouseInputSchema, req.body))))
  // Zones, bins and staff can be prepared while the warehouse waits for its approval.
  .get('/zones', needs('view'), send((req) => warehouses.zones(wid(req))))
  .post('/zones', needs('manage'), send((req) => warehouses.saveZone(wid(req), null, parse(c.zoneInputSchema, req.body)), 201))
  .put('/zones/:id', needs('manage'), send((req) => warehouses.saveZone(wid(req), id(req), parse(c.zoneInputSchema, req.body))))
  .get('/bins', needs('view'), send((req) => warehouses.bins(wid(req))))
  .post('/bins', needs('manage'), send((req) => warehouses.addBins(wid(req), parse(c.binsInputSchema, req.body)), 201))
  .put('/bins/:id/active', needs('manage'), send((req) => warehouses.setBin(wid(req), id(req), parse(c.activeSchema, req.body).isActive)))
  .get('/staff', needs('manage'), send((req) => staff.list(wid(req))))
  .post('/staff', needs('manage'), send((req, res) => staff.invite(wid(req), me(res), parse(c.staffInputSchema, req.body)), 201))
  .post('/staff/:id/remove', needs('manage'), send((req, res) => staff.remove(wid(req), accountOf(res), id(req))))
  .use(isOpen)
  .get('/board', needs('view'), send((req) => floor.board(wid(req))))
  // Contracts
  .get('/contracts', needs('manage'), send((req) => contracts.list(at(req))))
  .get('/contracts/:id', needs('manage'), send((req) => contracts.get(at(req), id(req))))
  .get('/contracts/:id/usage', needs('manage'), send((req) => contracts.usage(at(req), id(req))))
  .post('/contracts/:id/quote', needs('manage'), send((req, res) => contracts.quote(wid(req), me(res), id(req), parse(c.quoteInputSchema, req.body))))
  .post('/contracts/:id/decline', needs('manage'), send((req, res) => contracts.decline(at(req), me(res), id(req), reason(req))))
  .post('/contracts/:id/suspend', needs('manage'), send((req, res) => contracts.suspend(wid(req), me(res), id(req), reason(req))))
  .post('/contracts/:id/resume', needs('manage'), send((req, res) => contracts.resume(wid(req), me(res), id(req))))
  .post('/contracts/:id/notice', needs('manage'), send((req, res) => contracts.giveNotice(at(req), me(res), id(req), reason(req))))
  .post('/contracts/:id/end', needs('manage'), send((req, res) => contracts.end(wid(req), me(res), id(req), parse(c.endContractSchema, req.body))))
  .get('/invoices', needs('manage'), send((req) => invoices.list(at(req))))
  .get('/invoices/:id', needs('manage'), send((req) => invoices.get(at(req), id(req))))
  // Stock
  .get('/stock', needs('view'), send((req) => stock.stock(at(req))))
  .get('/movements', needs('manage'), send((req) => stock.movements(at(req))))
  .post('/stock/move', needs('floor'), send((req, res) => stock.moveStock(wid(req), me(res), parse(c.moveStockSchema, req.body))))
  .post('/stock/damage', needs('floor'), send((req, res) => stock.markDamaged(wid(req), me(res), parse(c.damageStockSchema, req.body))))
  .post('/stock/correct', needs('manage'), send((req, res) => stock.correct(wid(req), me(res), parse(c.correctStockSchema, req.body))))
  .post('/batches/:id/block', needs('manage'), send((req, res) => {
    const { isBlocked, reason: why } = parse(c.blockBatchSchema, req.body)
    return stock.blockBatch(wid(req), me(res), id(req), isBlocked, why)
  }))
  .get('/count-tasks', needs('floor'), send((req) => stock.countTasks(wid(req))))
  .post('/count-tasks/:id/close', needs('manage'), send((req, res) => stock.closeCount(wid(req), me(res), id(req))))
  // Arrivals
  .get('/inbounds', needs('floor'), send((req) => inbound.list(at(req))))
  .get('/inbounds/:id', needs('floor'), send((req) => inbound.get(at(req), id(req))))
  .post('/inbounds/:id/arrive', needs('floor'), send((req, res) => inbound.arrive(wid(req), me(res), id(req))))
  .post('/inbounds/:id/check', needs('floor'), send((req, res) => inbound.startCheck(wid(req), me(res), id(req))))
  .post('/inbounds/:id/lines', needs('floor'), send((req, res) => inbound.count(wid(req), me(res), id(req), parse(c.countLineSchema, req.body))))
  .post('/inbounds/:id/finish', needs('floor'), send((req, res) => inbound.finishCheck(wid(req), me(res), id(req))))
  .post('/inbounds/:id/go-on', needs('manage'), send((req, res) => inbound.goOn(wid(req), me(res), id(req))))
  .post('/inbounds/:id/reject', needs('manage'), send((req, res) => inbound.reject(wid(req), me(res), id(req), reason(req))))
  .post('/inbounds/:id/put-away', needs('floor'), send((req, res) => inbound.putAway(wid(req), me(res), id(req), parse(c.putAwaySchema, req.body))))
  // Orders
  .get('/orders', needs('view'), send((req) => orders.list(at(req), statusQuery(req))))
  .get('/orders/:id', needs('view'), send((req) => orders.get(at(req), id(req))))
  .post('/orders/:id/hold', needs('manage'), send((req, res) => orders.holdByHand(wid(req), me(res), id(req), reason(req))))
  .post('/orders/:id/allocate', needs('manage'), send((req, res) => orders.tryAgain(at(req), me(res), id(req))))
  .post('/orders/:id/cancel', needs('manage'), send((req, res) => orders.cancel(at(req), me(res), id(req), reason(req))))
  .post('/orders/:id/pack', needs('floor'), send((req, res) => floor.pack(wid(req), me(res), id(req), parse(c.packInputSchema, req.body))))
  .post('/orders/:id/outcome', needs('dispatch'), send((req, res) => floor.outcome(wid(req), me(res), id(req), parse(c.outcomeSchema, req.body))))
  .post('/orders/:id/put-back', needs('floor'), send((req, res) => orders.putBack(wid(req), me(res), id(req), parse(c.putBackSchema, req.body))))
  .post('/orders/:id/close-return', needs('manage'), send((req, res) => orders.closeReturn(wid(req), me(res), id(req), reason(req))))
  // Pick lists and dispatch
  .get('/pick-lists', needs('floor'), send((req) => floor.pickLists(wid(req))))
  .post('/pick-lists', needs('floor'), send((req, res) => floor.startPicking(wid(req), accountOf(res), parse(c.pickListInputSchema, req.body).orderIds), 201))
  .get('/pick-lists/:id', needs('floor'), send((req) => floor.pickList(wid(req), id(req))))
  .post('/pick-lists/:id/scan', needs('floor'), send((req, res) => floor.pick(wid(req), me(res), id(req), parse(c.pickScanSchema, req.body))))
  .post('/pick-lists/:id/short', needs('floor'), send((req, res) => floor.shortPick(wid(req), me(res), id(req), parse(c.shortPickSchema, req.body))))
  .get('/dispatches', needs('dispatch'), send((req) => floor.dispatches(wid(req))))
  .post('/dispatches', needs('dispatch'), send((req, res) => floor.openDispatch(wid(req), me(res), parse(c.dispatchInputSchema, req.body)), 201))
  .post('/dispatches/:id/scan', needs('dispatch'), send((req) => floor.load(wid(req), id(req), parse(c.dispatchScanSchema, req.body).code)))
  .post('/dispatches/:id/parcels/:parcelId/remove', needs('dispatch'), send((req) => floor.unload(wid(req), id(req), param(req, 'parcelId'))))
  .post('/dispatches/:id/hand-over', needs('dispatch'), send((req, res) => floor.handOver(wid(req), me(res), id(req), parse(c.handOverSchema, req.body))))
  .use(warehouseWorkRoutes)

const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/me', send((_req, res) => warehouses.me(accountOf(res))))
  // The Vendor app asks these two lists whether this login has something to do here.
  .get('/warehouses', send(async (_req, res) => {
    const { seller: goods, warehouses: places } = await warehouses.me(accountOf(res))
    return [...places, ...(goods ? [goods] : [])]
  }))
  .get('/invites', send((_req, res) => staff.invites(accountOf(res).phone)))
  .post('/invites/:id/accept', send((req, res) => staff.accept(accountOf(res).phone, id(req))))
  .put('/seller', send((req, res) => warehouses.saveSeller(me(res), parse(c.sellerInputSchema, req.body))))
  .post('/warehouses', send((req, res) => warehouses.register(me(res), parse(c.warehouseInputSchema, req.body)), 201))
  // The photo of damaged goods. The answer is the path to save with the count.
  .post('/photos', uploadSingle('file', 'image'), send(async (req) => {
    if (!req.file) throw ApiError.validation({ file: 'Choose a photo.' })
    return { path: await saveFile('warehousing/damage', req.file.buffer, path.extname(req.file.originalname)) }
  }, 201))
  .use('/seller', sellerRoutes)
  .use('/warehouses/:warehouseId', warehouseRoutes)

const adminRoutes = Router()
  .use(requireStaff('admin'))
  .get('/warehouses', send(() => warehouses.listAll()))
  .post('/warehouses', send((req, res) => warehouses.addOurs(staffOf(res).id, parse(c.ownWarehouseInputSchema, req.body)), 201))
  .post('/warehouses/:id/decision', send((req, res) => warehouses.decide(id(req), staffOf(res).id, parse(c.approvalSchema, req.body))))
  .put('/warehouses/:id/active', send((req, res) => warehouses.setActive(id(req), staffOf(res).id, parse(c.activeSchema, req.body).isActive)))
  // For disputes about stock: what is there, and how it came to that.
  .get('/warehouses/:id/stock', send((req) => stock.stock({ warehouseId: id(req) })))
  .get('/warehouses/:id/movements', send((req) => stock.movements({ warehouseId: id(req) })))
  .get('/contracts', send(() => contracts.list({})))
  .get('/invoices', send(() => invoices.list({})))
  .get('/invoices/:id', send((req) => invoices.get({}, id(req))))

export const warehousingRoutes = Router().use('/sensors', sensorRoutes).use('/partner', partnerRoutes).use('/admin', adminRoutes)
