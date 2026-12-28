import type { AdminCreateRestaurant, AdminRestaurantInput, RestaurantDetails } from '@contracts/food/restaurants'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { ApiError } from '@/utils/ApiError'
import { removeFiles } from './documents.service'
import { toOwnedDto } from './restaurants.service'
import { getSettings } from './settings.service'

/** An admin adds, changes or removes a restaurant. Approval, commission and the on/off switch are in restaurants.service. */

async function toRow({ location, ...input }: AdminRestaurantInput) {
  const { maxRadiusKm } = await getSettings()
  if (input.serviceRadiusKm && input.serviceRadiusKm > maxRadiusKm) {
    throw ApiError.validation({ serviceRadiusKm: `The delivery radius cannot be more than ${maxRadiusKm} km.` })
  }
  return { ...input, ...location }
}

/** Approved at once. The owner signs in with their phone: their account is made here when they have none. */
export async function create(staffId: string, { ownerPhone: phone, ...input }: AdminCreateRestaurant) {
  const data = await toRow(input)
  const row = await db.$transaction(async (tx) => {
    // skipDuplicates makes it safe when the owner signs in for the first time at the same moment.
    await tx.account.createMany({ data: [{ phone, role: 'partner', name: input.ownerName }], skipDuplicates: true })
    const owner = await tx.account.findUniqueOrThrow({ where: { phone_role: { phone, role: 'partner' } } })
    if (!owner.isActive) throw ApiError.validation({ ownerPhone: 'The account with this number is blocked.' })
    return tx.foodRestaurant.create({ data: { ...data, ownerId: owner.id, status: 'approved' } })
  })
  await recordAudit(staffId, 'food.restaurant.create', 'food_restaurant', row.id, { name: row.name, ownerId: row.ownerId })
  return toOwnedDto(row)
}

export async function update(id: string, staffId: string, input: AdminRestaurantInput) {
  const data = await toRow(input)
  const { count } = await db.foodRestaurant.updateMany({ where: { id }, data })
  if (!count) throw ApiError.notFound('Restaurant')
  await recordAudit(staffId, 'food.restaurant.edit', 'food_restaurant', id, data)
  return toOwnedDto(await db.foodRestaurant.findUniqueOrThrow({ where: { id } }))
}

export async function details(id: string): Promise<RestaurantDetails> {
  const row = await db.foodRestaurant.findUnique({ where: { id }, select: { ownerId: true } })
  if (!row) throw ApiError.notFound('Restaurant')
  const [owner, ownerRestaurants, items, orders, delivered] = await Promise.all([
    db.account.findUnique({ where: { id: row.ownerId }, select: { name: true, phone: true, email: true, isActive: true } }),
    db.foodRestaurant.count({ where: { ownerId: row.ownerId } }),
    db.foodItem.count({ where: { restaurantId: id, isDeleted: false } }),
    db.foodOrder.count({ where: { restaurantId: id } }),
    db.foodOrder.count({ where: { restaurantId: id, deliveredAt: { not: null } } }),
  ])
  return { owner: owner ?? { name: '', phone: '', email: null, isActive: false }, ownerRestaurants, items, orders, delivered }
}

const isReferenced = (error: unknown) => (error as { code?: unknown } | undefined)?.code === 'P2003'
const inUse = () =>
  ApiError.conflict('This restaurant has orders or payments, which must be kept. Ban it or switch it off instead.', 'RESTAURANT_IN_USE')

/** Only one without a single order or payment can go, with its menu and papers. The owner keeps their account. */
export async function remove(id: string, staffId: string) {
  const ofRestaurant = { where: { restaurantId: id } }
  const papers = { where: { ownerKind: 'restaurant', ownerId: id } }
  const { name, files } = await db
    .$transaction(async (tx) => {
      const row = await tx.foodRestaurant.findUnique({ where: { id }, select: { name: true } })
      if (!row) throw ApiError.notFound('Restaurant')
      const kept = await Promise.all([
        tx.foodOrder.count(ofRestaurant),
        tx.foodWithdrawal.count(ofRestaurant),
        tx.foodTableBooking.count(ofRestaurant),
        tx.foodPayout.count({ where: { party: 'restaurant', partyId: id } }),
      ])
      if (kept.some(Boolean)) throw inUse()

      const items = await tx.foodItem.findMany({ ...ofRestaurant, select: { id: true } })
      const documents = await tx.foodDocument.findMany({ ...papers, select: { filePath: true } })
      await tx.foodFavorite.deleteMany({ where: { targetId: { in: [id, ...items.map((item) => item.id)] } } })
      await tx.foodItem.deleteMany(ofRestaurant)
      await tx.foodAddon.deleteMany(ofRestaurant)
      await tx.foodCategory.deleteMany(ofRestaurant)
      await tx.foodCombo.deleteMany(ofRestaurant)
      await tx.foodCoupon.deleteMany(ofRestaurant)
      await tx.foodDocument.deleteMany(papers)
      await tx.foodRestaurant.delete({ where: { id } })
      return { name: row.name, files: documents.map((document) => document.filePath) }
    })
    .catch((error: unknown) => {
      // An order that came in at the same moment: the database refuses, and nothing is deleted.
      throw isReferenced(error) ? inUse() : error
    })
  await recordAudit(staffId, 'food.restaurant.delete', 'food_restaurant', id, { name })
  await removeFiles(files)
}
