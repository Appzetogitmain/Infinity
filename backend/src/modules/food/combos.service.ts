import { comboLimits, comboLinesSchema, publicComboSchema, type ComboDto, type ComboInput, type PublicComboDto } from '@contracts/food/combos'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodCombo, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { comboProblems, linesProblem, mergeLines, separateTotal, unitPrice, type ComboDish } from './combos'
import { isServedNow } from './hours'

/**
 * Combos of dishes. An admin makes them, so they need no approval. A dish that leaves the menu, runs out or changes
 * its price is seen the next time the combo is read. The cart and the bill do not know combos yet.
 */

const entity = 'food_combo'

/** The dishes of these combos. Only those of the combo's own restaurant count. */
async function readDishes(ids: string[]) {
  const rows = await db.foodItem.findMany({ where: { id: { in: [...new Set(ids)] } }, include: { variants: true, category: true } })
  return rows.map((row) => ({
    id: row.id,
    restaurantId: row.restaurantId,
    isServedNow: isServedNow(row),
    dish: {
      name: row.name,
      pricePaise: row.pricePaise,
      sizes: row.variants,
      isOnMenu: !row.isDeleted && row.approvalStatus === 'approved' && row.category.isActive && row.category.approvalStatus === 'approved',
      isAvailable: row.isAvailable,
    } satisfies ComboDish,
  }))
}

async function toDtos(rows: FoodCombo[]) {
  const combos = rows.map((row) => ({ row, lines: comboLinesSchema.parse(row.lines) }))
  const [found, shops] = await Promise.all([
    readDishes(combos.flatMap(({ lines }) => lines.map((line) => line.itemId))),
    db.foodRestaurant.findMany({
      where: { id: { in: [...new Set(rows.map((row) => row.restaurantId))] } },
      select: { id: true, name: true, status: true, isActive: true },
    }),
  ])
  const shopOf = new Map(shops.map((shop) => [shop.id, shop]))
  return combos.map(({ row, lines }) => {
    const own = found.filter((item) => item.restaurantId === row.restaurantId)
    const dishes = new Map(own.map(({ id, dish }) => [id, dish]))
    const shop = shopOf.get(row.restaurantId)
    const combo: ComboDto = {
      id: row.id,
      restaurantId: row.restaurantId,
      restaurantName: shop?.name ?? '',
      name: row.name,
      description: row.description,
      image: row.image,
      pricePaise: row.pricePaise,
      separatePaise: separateTotal(lines, dishes),
      lines: lines.map((line) => ({
        ...line,
        name: dishes.get(line.itemId)?.name ?? 'Removed dish',
        pricePaise: unitPrice(dishes.get(line.itemId), line.sizeName) ?? 0,
      })),
      isActive: row.isActive,
      startsAt: row.startsAt?.toISOString() ?? null,
      endsAt: row.endsAt?.toISOString() ?? null,
      problems: [
        ...(shop?.status === 'approved' && shop.isActive ? [] : ['The restaurant is not on sale']),
        ...comboProblems(lines, row.pricePaise, dishes),
      ],
      createdAt: row.createdAt.toISOString(),
    }
    const served = new Set(own.filter((item) => item.isServedNow).map((item) => item.id))
    return { combo, isServedNow: lines.every((line) => served.has(line.itemId)) }
  })
}
const toDto = async (row: FoodCombo) => (await toDtos([row]))[0]!.combo

/** Every combo, the newest first. */
export const list = async () =>
  (await toDtos(await db.foodCombo.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 }))).map(({ combo }) => combo)

/** The combos customers can have now: switched on, inside their dates, and every dish on sale and served at this hour. */
export async function browse(restaurantId?: string, now = new Date()): Promise<PublicComboDto[]> {
  const where = {
    isActive: true,
    ...(restaurantId ? { restaurantId } : {}),
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
  } satisfies Prisma.FoodComboWhereInput
  const all = await toDtos(await db.foodCombo.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200 }))
  return all
    .filter(({ combo, isServedNow }) => combo.problems.length === 0 && isServedNow)
    // The contract keeps only what a customer may read.
    .map(({ combo }) => publicComboSchema.parse(combo))
}

export async function save(id: string | null, staffId: string, input: ComboInput) {
  const before = id ? await db.foodCombo.findUnique({ where: { id } }) : null
  if (id && !before) throw ApiError.notFound('Combo')
  if (before && before.restaurantId !== input.restaurantId) {
    throw ApiError.validation({ restaurantId: 'A combo stays with its restaurant. Make a new one instead.' })
  }
  if (!(await db.foodRestaurant.count({ where: { id: input.restaurantId } }))) throw ApiError.validation({ restaurantId: 'Choose a restaurant.' })
  if (!id && (await db.foodCombo.count({ where: { restaurantId: input.restaurantId } })) >= comboLimits.perRestaurant) {
    throw ApiError.conflict(`A restaurant can have at most ${comboLimits.perRestaurant} combos. Delete one first.`, 'COMBO_LIMIT')
  }

  const lines = mergeLines(input.lines)
  const wrong = linesProblem(lines)
  if (wrong) throw ApiError.validation({ lines: wrong })
  const found = await readDishes(lines.map((line) => line.itemId))
  const dishes = new Map(found.filter((item) => item.restaurantId === input.restaurantId).map(({ id: itemId, dish }) => [itemId, dish]))
  for (const { itemId, sizeName } of lines) {
    const dish = dishes.get(itemId)
    if (!dish?.isOnMenu) throw ApiError.validation({ lines: `Choose dishes on the menu of this restaurant.${dish ? ` "${dish.name}" is not on it.` : ''}` })
    if (unitPrice(dish, sizeName) === undefined) throw ApiError.validation({ lines: `Choose a size for "${dish.name}".` })
  }
  const separatePaise = separateTotal(lines, dishes)
  if (input.pricePaise >= separatePaise) {
    throw ApiError.validation({ pricePaise: `A combo must be cheaper than its dishes. They cost ₹${separatePaise / 100} one by one.` })
  }

  const data = { ...input, lines }
  const row = id ? await db.foodCombo.update({ where: { id }, data }) : await db.foodCombo.create({ data })
  await recordAudit(staffId, `food.combo.${id ? 'update' : 'create'}`, entity, row.id, data)
  return toDto(row)
}

export async function setActive(id: string, staffId: string, isActive: boolean) {
  const { count } = await db.foodCombo.updateMany({ where: { id }, data: { isActive } })
  if (!count) throw ApiError.notFound('Combo')
  await recordAudit(staffId, 'food.combo.active', entity, id, { isActive })
  return toDto(await db.foodCombo.findUniqueOrThrow({ where: { id } }))
}

export async function remove(id: string, staffId: string) {
  const row = await db.foodCombo.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Combo')
  await db.foodCombo.deleteMany({ where: { id } })
  await recordAudit(staffId, 'food.combo.delete', entity, id, { name: row.name, restaurantId: row.restaurantId })
}
