import { z } from 'zod'
import { driverStatuses } from '../accounts'
import { addressSchema } from '../addresses'
import { adminReviewSchema, foodStates } from './index'

/**
 * The admin's pages about people: delivery partners, customers and what customers said in reviews.
 * Accounts belong to the whole app. Everything counted here (orders, money) is from Food orders only.
 */

const money = z.number().int()
const count = z.number().int()
const search = z.string().trim().max(80).default('')
const personFields = {
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  /** False: the account is blocked in the whole app. */
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
}

const orderLineSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  restaurantName: z.string(),
  status: z.enum(foodStates),
  totalPaise: money,
  createdAt: z.iso.datetime(),
})
export type PersonOrder = z.infer<typeof orderLineSchema>

/* ---------- Delivery partners ---------- */

export const listDeliveryPartnersSchema = z.object({ status: z.enum(driverStatuses).default('approved') })

export const deliveryPartnerSchema = z.object({
  accountId: z.uuid(),
  ...personFields,
  vehicleType: z.string(),
  vehicleNumber: z.string(),
  status: z.enum(driverStatuses),
  rejectionReason: z.string(),
  isOnline: z.boolean(),
  /** When the partner's phone last said where it is. */
  locatedAt: z.iso.datetime().nullable(),
  /** The active delivery zone of that place. */
  zoneName: z.string().nullable(),
  /** Food orders they accepted. */
  orders: count,
  /** Those not finished yet. */
  openOrders: count,
  deliveries: count,
  /** The same sums as the settlement pages: cash taken, trip pay earned, cash handed in and money paid to them. */
  cashPaise: money,
  tripPayPaise: money,
  handedInPaise: money,
  paidPaise: money,
  /** Cash of ours they hold now. */
  owesPaise: money,
  /** What we owe them now. */
  duePaise: money,
})
export type DeliveryPartnerDto = z.infer<typeof deliveryPartnerSchema>
export const deliveryPartnerOrdersSchema = z.array(orderLineSchema)

/* ---------- Customers ---------- */

export const customerSorts = ['newest', 'name_asc', 'name_desc', 'orders_asc', 'orders_desc'] as const

export const listPeopleCustomersSchema = z.object({
  status: z.enum(['active', 'blocked']).optional(),
  search,
  /** A day in Indian time on which they ordered food. */
  orderedOn: z.iso.date().optional(),
  joinedOn: z.iso.date().optional(),
  sort: z.enum(customerSorts).default('newest'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(50),
})
export type ListPeopleCustomers = z.infer<typeof listPeopleCustomersSchema>

export const peopleCustomerSchema = z.object({
  id: z.uuid(),
  ...personFields,
  orders: count,
  /** The total of their delivered orders. */
  spentPaise: money,
})
export type PeopleCustomer = z.infer<typeof peopleCustomerSchema>
/** `total` counts everyone who fits the filters, not only the rows sent. */
export const peopleCustomersSchema = z.object({ rows: z.array(peopleCustomerSchema), total: count })

export const customerDetailSchema = peopleCustomerSchema.extend({
  delivered: count,
  cancelled: count,
  /** Where they had food sent. The address book itself is only on their phone. */
  addresses: z.array(addressSchema),
  recentOrders: z.array(orderLineSchema),
})
export type CustomerDetail = z.infer<typeof customerDetailSchema>

/* ---------- Reviews ---------- */

export const starLevels = [5, 4, 3, 2, 1] as const

export const listPeopleReviewsSchema = z.object({
  /** Hidden reviews are a list of their own: they do not count in a rating. */
  hidden: z.stringbool().default(false),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  search,
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(10),
})
export type ListPeopleReviews = z.infer<typeof listPeopleReviewsSchema>

export const reviewSummarySchema = z.object({
  total: count,
  /** Null while there is no review. */
  average: z.number().nullable(),
  /** The share with 4 or 5 stars, 0 to 100. */
  happyPercent: count,
  /** How many have 1 or 2 stars. */
  unhappy: count,
  /** From 5 stars down to 1. */
  levels: z.array(z.object({ stars: count, count, percent: count })),
})
export type ReviewSummary = z.infer<typeof reviewSummarySchema>
/** The summary covers every star level; `total` counts only the rating that was picked. */
export const peopleReviewsSchema = z.object({ rows: z.array(adminReviewSchema), total: count, summary: reviewSummarySchema })
