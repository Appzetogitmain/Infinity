import type { BrandDto, BrandInput, PublicBrandDto } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Brands of dishes, such as a chain, for "Shop by brand". An admin makes them and puts dishes under them. */

/** Deleted dishes do not count: nobody can see them under the brand. */
const withCount = { _count: { select: { items: { where: { isDeleted: false } } } } } satisfies Prisma.FoodBrandInclude
type BrandRow = Prisma.FoodBrandGetPayload<{ include: typeof withCount }>

const toDto = ({ id, name, logo, isActive, sortOrder, _count }: BrandRow): BrandDto => ({
  id,
  name,
  logo,
  isActive,
  sortOrder,
  itemCount: _count.items,
})

const order = [{ sortOrder: 'asc' }, { name: 'asc' }] satisfies Prisma.FoodBrandOrderByWithRelationInput[]

export const list = async () => (await db.foodBrand.findMany({ include: withCount, orderBy: order, take: 500 })).map(toDto)

/** The brands customers can choose. One without a dish on sale is left out, so it never opens an empty page. */
export const browse = async (): Promise<PublicBrandDto[]> =>
  (
    await db.foodBrand.findMany({
      where: {
        isActive: true,
        items: { some: { approvalStatus: 'approved', isDeleted: false, restaurant: { status: 'approved', isActive: true } } },
      },
      orderBy: order,
      take: 100,
    })
  ).map(({ id, name, logo }) => ({ id, name, logo }))

export async function save(id: string | null, staffId: string, input: BrandInput) {
  if (id && !(await db.foodBrand.count({ where: { id } }))) throw ApiError.notFound('Brand')
  const brand = id
    ? await db.foodBrand.update({ where: { id }, data: input, include: withCount })
    : await db.foodBrand.create({ data: input, include: withCount })
  await recordAudit(staffId, id ? 'food.brand.update' : 'food.brand.create', 'food_brand', brand.id, input)
  return toDto(brand)
}

/** Only a brand no dish uses can go. To retire one that is in use, switch it off. */
export async function remove(id: string, staffId: string) {
  const brand = await db.foodBrand.findUnique({ where: { id }, include: withCount })
  if (!brand) throw ApiError.notFound('Brand')
  const dishes = brand._count.items
  if (dishes) {
    throw ApiError.conflict(
      `${dishes} ${dishes === 1 ? 'dish uses' : 'dishes use'} this brand. Take the brand off first, or switch it off instead.`,
      'BRAND_IN_USE'
    )
  }
  await db.foodBrand.delete({ where: { id } })
  await recordAudit(staffId, 'food.brand.delete', 'food_brand', id, { name: brand.name })
}
