import { Router, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { decisionSchema } from '@contracts/accounts'
import * as c from '@contracts/food'
import { adminCategoryInputSchema, browseCategoriesSchema, categoryActiveSchema } from '@contracts/food/categories'
import { accountOf, requireAccount } from '@/core/auth/accounts'
import { requireStaff, staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import * as banners from './banners.service'
import * as brands from './brands.service'
import * as categories from './categories.service'
import { changed, nextVersion } from './changes'
import { getContent, saveContent } from './content.service'
import * as coupons from './coupons.service'
import { diningAdminRoutes, diningCustomerRoutes, diningPartnerRoutes } from './dining.routes'
import { documentAdminRoutes, documentDriverRoutes, documentPartnerRoutes } from './documents.routes'
import * as feed from './feed.service'
import { financeAdminRoutes } from './finance.routes'
import { marketingAdminRoutes } from './marketing.routes'
import { menuAdminRoutes, menuPublicRoutes } from './menu-admin.routes'
import * as menu from './menu.service'
import { notificationAccountRoutes, notificationAdminRoutes } from './notifications.routes'
import { orderDeskAdminRoutes } from './order-desk.routes'
import * as orders from './orders.service'
import * as payouts from './payouts.service'
import { peopleAdminRoutes } from './people.routes'
import { priceCart } from './quote.service'
import * as reports from './reports.service'
import { restaurantAdminRoutes } from './restaurants.routes'
import * as restaurants from './restaurants.service'
import { getSettings, saveSettings } from './settings.service'
import { withdrawalAdminRoutes, withdrawalPartnerRoutes } from './withdrawals.routes'
import { zoneAdminRoutes, zonePublicRoutes } from './zones.routes'

/** Sends what the function returns. */
const send =
  (run: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res) => {
    const data = (await run(req, res)) ?? null
    res.status(status).json({ success: true, data })
  }

const param = (req: Request, name: string) => parse(z.object({ [name]: z.uuid() }), req.params)[name] as string
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100) })
const statusFilter = z.object({ status: z.enum(c.approvalStatuses).optional() })
const contentKey = (req: Request) => parse(z.object({ key: z.enum(c.foodContentKeys) }), req.params).key
const waitingFilter = z.object({ waiting: z.stringbool().default(false) })

/* ---------- Customer: browsing needs no login ---------- */

const customer = (_req: Request, res: Response) => orders.customerScope(accountOf(res).id)

const customerRoutes = Router()
  .get('/categories', send((req) => categories.browse(parse(browseCategoriesSchema, req.query))))
  .get('/categories/all', send(() => categories.getAll()))
  /** Answers when an admin changes something. The app keeps this open, so it shows the change at once. */
  .get('/changes', send((req) => nextVersion(Number(req.query.seen))))
  .get('/content/:key', send((req) => getContent(contentKey(req))))
  .get('/offers', send((req) => coupons.offers(parse(c.listOffersSchema, req.query).restaurantId)))
  .get('/restaurants', send((req) => restaurants.browse(parse(c.browseRestaurantsSchema, req.query))))
  .get('/restaurants/:id', send((req) => menu.customerMenu(param(req, 'id'))))
  .get('/restaurants/:id/reviews', send((req) => feed.reviews(param(req, 'id'))))
  .get('/dishes', send((req) => feed.dishes(parse(c.browseDishesSchema, req.query))))
  .get('/banners', send(() => feed.banners()))
  .get('/brands', send(() => brands.browse()))
  .use(zonePublicRoutes)
  .use(menuPublicRoutes)
  .use(diningCustomerRoutes)
  .use(['/quote', '/orders', '/favorites'], requireAccount('customer'))
  .get('/favorites', send((_req, res) => feed.favorites(accountOf(res).id)))
  .put('/favorites', send((req, res) => feed.saveFavorite(accountOf(res).id, parse(c.favoriteSchema, req.body))))
  .delete(
    '/favorites/:kind/:id',
    send((req, res) => feed.removeFavorite(accountOf(res).id, parse(c.favoriteSchema, req.params)))
  )
  .post(
    '/orders/:id/review',
    send((req, res) => feed.addReview(accountOf(res).id, param(req, 'id'), parse(c.reviewInputSchema, req.body)), 201)
  )
  .post('/quote', send(async (req, res) => (await priceCart(accountOf(res).id, parse(c.cartSchema, req.body))).quote))
  .post(
    '/orders',
    send((req, res) => {
      const { 'idempotency-key': key } = parse(keySchema, req.headers)
      return orders.place(accountOf(res), parse(c.placeFoodOrderSchema, req.body), key)
    }, 201)
  )
  .get('/orders', send((req, res) => orders.list(customer(req, res), parse(c.listOrdersSchema, req.query))))
  .get('/orders/:id', send((req, res) => orders.follow(accountOf(res).id, param(req, 'id'))))
  .post(
    '/orders/:id/cancel',
    send((req, res) => {
      const { reason } = parse(c.cancelOrderSchema, req.body ?? {})
      return orders.changeStatus(customer(req, res), param(req, 'id'), { to: 'cancelled_by_customer', reason })
    })
  )

/* ---------- Restaurant owner ---------- */

/** Everything under one restaurant is only for its owner. */
const ownsRestaurant: RequestHandler = async (req, res, next) => {
  await restaurants.ownRestaurant(accountOf(res).id, param(req, 'restaurantId'))
  next()
}
const shop = (req: Request) => param(req, 'restaurantId')
const kitchen = (req: Request, res: Response) => orders.restaurantScope(shop(req), accountOf(res).id)

const partnerRoutes = Router()
  .use(requireAccount('partner'))
  .get('/restaurants', send((_req, res) => restaurants.listOwn(accountOf(res).id)))
  .post(
    '/restaurants',
    send((req, res) => restaurants.register(accountOf(res).id, parse(c.createRestaurantSchema, req.body)), 201)
  )
  .use('/restaurants/:restaurantId', ownsRestaurant)
  .use('/restaurants/:restaurantId', documentPartnerRoutes)
  .use('/restaurants/:restaurantId', withdrawalPartnerRoutes)
  .use('/restaurants/:restaurantId', diningPartnerRoutes)
  .put(
    '/restaurants/:restaurantId',
    send((req, res) => restaurants.resubmit(accountOf(res).id, shop(req), parse(c.createRestaurantSchema, req.body)))
  )
  .patch(
    '/restaurants/:restaurantId',
    send((req, res) => restaurants.updateOwn(accountOf(res).id, shop(req), parse(c.updateRestaurantSchema, req.body)))
  )
  /** Earned, paid and due, the payouts, and the delivered orders of the days asked for. */
  .get(
    '/restaurants/:restaurantId/earnings',
    send((req) => payouts.earnings(shop(req), parse(c.restaurantEarningsQuerySchema, req.query)))
  )
  .get('/restaurants/:restaurantId/menu', send((req) => menu.ownerMenu(shop(req))))
  .post(
    '/restaurants/:restaurantId/categories',
    send((req) => categories.createOwn(shop(req), parse(c.categoryInputSchema, req.body)), 201)
  )
  .put(
    '/restaurants/:restaurantId/categories/:id',
    send((req) => categories.updateOwn(shop(req), param(req, 'id'), parse(c.categoryInputSchema, req.body)))
  )
  .post(
    '/restaurants/:restaurantId/items',
    send((req) => menu.createItem(shop(req), parse(c.itemInputSchema, req.body)), 201)
  )
  .put(
    '/restaurants/:restaurantId/items/:id',
    send((req) => menu.updateItem(shop(req), param(req, 'id'), parse(c.itemInputSchema, req.body)))
  )
  .patch(
    '/restaurants/:restaurantId/items/:id',
    send((req) => menu.setItemAvailable(shop(req), param(req, 'id'), parse(c.availabilitySchema, req.body).isAvailable))
  )
  .delete('/restaurants/:restaurantId/items/:id', send((req) => menu.removeItem(shop(req), param(req, 'id'))))
  .post(
    '/restaurants/:restaurantId/addons',
    send((req) => menu.createAddon(shop(req), parse(c.addonInputSchema, req.body)), 201)
  )
  .put(
    '/restaurants/:restaurantId/addons/:id',
    send((req) => menu.updateAddon(shop(req), param(req, 'id'), parse(c.addonInputSchema, req.body)))
  )
  .patch(
    '/restaurants/:restaurantId/addons/:id',
    send((req) => menu.setAddonAvailable(shop(req), param(req, 'id'), parse(c.availabilitySchema, req.body).isAvailable))
  )
  .delete('/restaurants/:restaurantId/addons/:id', send((req) => menu.removeAddon(shop(req), param(req, 'id'))))
  .get(
    '/restaurants/:restaurantId/orders',
    send((req, res) => orders.list(kitchen(req, res), parse(c.listOrdersSchema, req.query)))
  )
  .get('/restaurants/:restaurantId/orders/:id', send((req, res) => orders.get(kitchen(req, res), param(req, 'id'))))
  .post(
    '/restaurants/:restaurantId/orders/:id/status',
    send((req, res) => orders.changeStatus(kitchen(req, res), param(req, 'id'), parse(c.changeFoodStatusSchema, req.body)))
  )
  .post('/restaurants/:restaurantId/orders/:id/resend', send((req, res) => orders.resend(kitchen(req, res), param(req, 'id'))))

/* ---------- Driver ---------- */

const driver = (res: Response) => orders.driverScope(accountOf(res).id)

const driverRoutes = Router()
  .use(requireAccount('driver'))
  .use(documentDriverRoutes)
  .get('/offers', send((_req, res) => orders.offers(accountOf(res).id)))
  .post('/orders/:id/accept', send((req, res) => orders.accept(accountOf(res).id, param(req, 'id'))))
  .get('/orders', send((req, res) => orders.list(driver(res), parse(c.listOrdersSchema, req.query))))
  .get('/orders/:id', send((req, res) => orders.get(driver(res), param(req, 'id'))))
  .post(
    '/orders/:id/status',
    send((req, res) => orders.changeStatus(driver(res), param(req, 'id'), parse(c.changeFoodStatusSchema, req.body)))
  )
  .post(
    '/orders/:id/release',
    send((req, res) => orders.release(accountOf(res).id, param(req, 'id'), parse(c.cancelOrderSchema, req.body ?? {}).reason))
  )

/* ---------- Admin ---------- */

const staff = (res: Response) => staffOf(res).id
const admin = (res: Response) => orders.adminScope(staff(res))

const adminRoutes = Router()
  .use(requireStaff('admin'))
  // Whatever an admin adds, changes or removes below, the open apps hear of it.
  .use((req, res, next) => {
    if (req.method !== 'GET') res.on('finish', changed)
    next()
  })
  .use(documentAdminRoutes)
  .use(zoneAdminRoutes)
  .use(restaurantAdminRoutes)
  .use(financeAdminRoutes)
  .use(withdrawalAdminRoutes)
  .use(diningAdminRoutes)
  .use(menuAdminRoutes)
  .use(orderDeskAdminRoutes)
  .use(peopleAdminRoutes)
  .use(marketingAdminRoutes)
  .use(notificationAdminRoutes)
  .get('/summary', send(() => orders.summary()))
  .get('/report', send((req) => reports.report(parse(c.foodReportQuerySchema, req.query).days)))
  .get('/customers', send((req) => reports.customers(parse(c.listFoodCustomersSchema, req.query))))
  .get('/content/:key', send((req) => getContent(contentKey(req))))
  .put(
    '/content/:key',
    send((req, res) => saveContent(contentKey(req), parse(c.foodContentSchemas[contentKey(req)], req.body), staff(res)))
  )
  .get('/settings', send(() => getSettings()))
  .put('/settings', send((req, res) => saveSettings(parse(c.foodSettingsSchema, req.body), staff(res))))
  .get('/restaurants', send((req) => restaurants.listAll(parse(statusFilter, req.query).status)))
  .patch(
    '/restaurants/:id',
    send((req, res) => restaurants.updateAsAdmin(param(req, 'id'), staff(res), parse(c.adminUpdateRestaurantSchema, req.body)))
  )
  .post(
    '/restaurants/:id/decision',
    send((req, res) => restaurants.decide(param(req, 'id'), staff(res), parse(decisionSchema, req.body)))
  )
  .get('/categories', send(() => categories.list()))
  .get('/categories/all', send(() => categories.getAll()))
  .post('/categories', send((req, res) => categories.save(null, staff(res), parse(adminCategoryInputSchema, req.body)), 201))
  .put('/categories/all', send((req, res) => categories.saveAll(parse(categories.allSchema, req.body), staff(res))))
  .put(
    '/categories/:id',
    send((req, res) => categories.save(param(req, 'id'), staff(res), parse(adminCategoryInputSchema, req.body)))
  )
  .patch(
    '/categories/:id',
    send((req, res) => categories.setActive(param(req, 'id'), staff(res), parse(categoryActiveSchema, req.body).isActive))
  )
  .delete('/categories/:id', send((req, res) => categories.remove(param(req, 'id'), staff(res))))
  .post(
    '/categories/:id/decision',
    send((req, res) => categories.decide(param(req, 'id'), staff(res), parse(decisionSchema, req.body)))
  )
  /** Gives a restaurant's category to every restaurant. */
  .post('/categories/:id/share', send((req, res) => categories.share(param(req, 'id'), staff(res))))
  .get('/items', send((req) => menu.listItems(parse(waitingFilter, req.query).waiting)))
  .patch(
    '/items/:id',
    send((req, res) => menu.setFreeDelivery(param(req, 'id'), staff(res), parse(c.freeDeliverySchema, req.body).isFreeDelivery))
  )
  .put(
    '/items/:id/flags',
    send((req, res) => menu.setItemFlags(param(req, 'id'), staff(res), parse(c.itemFlagsSchema, req.body)))
  )
  .put(
    '/items/:id/brand',
    send((req, res) => menu.setItemBrand(param(req, 'id'), staff(res), parse(c.itemBrandSchema, req.body).brandId))
  )
  .post('/items/:id/decision', send((req, res) => menu.decideItem(param(req, 'id'), staff(res), parse(decisionSchema, req.body))))
  .get('/addons', send((req) => menu.listAddons(parse(waitingFilter, req.query).waiting)))
  .post(
    '/addons/:id/decision',
    send((req, res) => menu.decideAddon(param(req, 'id'), staff(res), parse(decisionSchema, req.body)))
  )
  .get('/coupons', send(() => coupons.list()))
  .post('/coupons', send((req, res) => coupons.save(null, staff(res), parse(c.couponInputSchema, req.body)), 201))
  .put('/coupons/:id', send((req, res) => coupons.save(param(req, 'id'), staff(res), parse(c.couponInputSchema, req.body))))
  .get('/banners', send(() => banners.list()))
  .post('/banners', send((req, res) => banners.save(null, staff(res), parse(c.bannerInputSchema, req.body)), 201))
  .put('/banners/:id', send((req, res) => banners.save(param(req, 'id'), staff(res), parse(c.bannerInputSchema, req.body))))
  .delete('/banners/:id', send((req, res) => banners.remove(param(req, 'id'), staff(res))))
  .get('/brands', send(() => brands.list()))
  .post('/brands', send((req, res) => brands.save(null, staff(res), parse(c.brandInputSchema, req.body)), 201))
  .put('/brands/:id', send((req, res) => brands.save(param(req, 'id'), staff(res), parse(c.brandInputSchema, req.body))))
  .delete('/brands/:id', send((req, res) => brands.remove(param(req, 'id'), staff(res))))
  .get('/reviews', send((req) => feed.adminReviews(parse(c.listAdminReviewsSchema, req.query).restaurantId)))
  .put(
    '/reviews/:id/hidden',
    send((req, res) => feed.setReviewHidden(param(req, 'id'), staff(res), parse(c.reviewHiddenSchema, req.body).isHidden))
  )
  .get('/payouts/restaurants', send(() => payouts.restaurants()))
  .get('/payouts/drivers', send(() => payouts.drivers()))
  .get('/payouts/reconciliation', send((req) => payouts.reconciliation(parse(c.reconciliationQuerySchema, req.query))))
  .get('/payouts', send((req) => payouts.ledger(parse(c.listPayoutsSchema, req.query))))
  .post('/payouts', send((req, res) => payouts.record(staff(res), parse(c.payoutInputSchema, req.body)), 201))
  .post(
    '/payouts/:id/reverse',
    send((req, res) => payouts.reverse(param(req, 'id'), staff(res), parse(c.reversePayoutSchema, req.body)), 201)
  )
  .get('/orders', send((req, res) => orders.list(admin(res), parse(c.listOrdersSchema, req.query))))
  .get('/orders/:id', send((req, res) => orders.get(admin(res), param(req, 'id'))))
  .post(
    '/orders/:id/status',
    send((req, res) => orders.changeStatus(admin(res), param(req, 'id'), parse(c.changeFoodStatusSchema, req.body)))
  )

export const foodRoutes = Router()
  .use(notificationAccountRoutes)
  .use('/admin', adminRoutes)
  .use('/partner', partnerRoutes)
  .use('/driver', driverRoutes)
  .use(customerRoutes)
