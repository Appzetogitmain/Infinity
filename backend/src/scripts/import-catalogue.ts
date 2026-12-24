import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { FILE_PREFIX } from '@contracts/files'
import { db } from '../config/database'
import { hasFile, keepFile, placeOf } from '../core/media/files'

/**
 * Adds restaurants, dishes, grocery stores and products from a catalogue file to the database.
 *
 *   npm run db:import -- <path to catalogue.json> [--photos[=<folder>]]
 *
 * With --photos the pictures are copied into this server's file storage and the database keeps their paths, in place
 * of links to the other system. A folder that already holds the files (same folders and names as in the links) is
 * read first; what it lacks is downloaded.
 *
 * Safe to run again: every row gets an id made from its key in the file, so a second run updates the same rows.
 * It never deletes anything. The file holds no owner details: each restaurant gets a made-up owner and phone number.
 * Keep catalogue files out of Git.
 */
const text = z.string().default('')
const shopSchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  description: text,
  addressLine: text,
  area: text,
  city: text,
  state: text,
  pincode: text,
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  cuisines: z.array(z.string()).default([]),
  isPureVeg: z.boolean().default(false),
  coverImage: text,
  logo: text,
  rating: z.number().default(0),
  totalRatings: z.number().default(0),
  open: text,
  close: text,
  openDays: z.array(z.string()).default([]),
  deliveryTime: text,
  deliveryMinutes: z.number().nullable().default(null),
  isAcceptingOrders: z.boolean().default(true),
  isActive: z.boolean().default(true),
  status: text,
  serviceRadiusKm: z.number().nullable().default(null),
  commissionPercent: z.number().nullable().default(null),
  storeType: text,
})
const categorySchema = z.object({ key: z.string().min(1), name: z.string().min(1), image: text, isActive: z.boolean().default(true), sortOrder: z.number().default(0) })
const itemSchema = z.object({
  key: z.string().min(1),
  shopKey: z.string(),
  categoryKey: z.string(),
  name: z.string().min(1),
  description: text,
  image: text,
  price: z.number(),
  basePrice: z.number().nullable().default(null),
  mrp: z.number().nullable().default(null),
  foodType: text,
  isActive: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
  isFreeDelivery: z.boolean().default(false),
  isRecommended: z.boolean().default(false),
  showIn99Store: z.boolean().default(false),
  minQuantity: z.number().default(1),
  maxQuantity: z.number().default(0),
  packaging: z.object({ amount: z.number(), units: z.number() }).nullable().default(null),
  approvalStatus: text,
  variants: z.array(z.object({ name: z.string(), price: z.number(), mrp: z.number().nullable().default(null), stock: z.number().nullable().default(null) })).default([]),
  brand: text,
  unitLabel: text,
  stock: z.number().nullable().default(null),
})
const fileSchema = z.object({
  food: z.object({ categories: z.array(categorySchema), restaurants: z.array(shopSchema), items: z.array(itemSchema) }),
  grocery: z.object({ categories: z.array(categorySchema), stores: z.array(shopSchema), products: z.array(itemSchema) }),
})

const file = process.argv[2]
const photosFlag = process.argv.slice(3).find((flag) => flag.startsWith('--photos'))
const photosFolder = photosFlag?.split('=')[1]
if (!file) {
  console.error('Give the path of the catalogue file: npm run db:import -- <file>')
  process.exit(1)
}
const { food, grocery } = fileSchema.parse(JSON.parse(readFileSync(file, 'utf8')))

/** The same key always gives the same id, in the shape of a UUID. */
function idOf(kind: string, key: string) {
  const hex = createHash('sha1').update(`catalogue:${kind}:${key}`).digest('hex')
  const variant = ((parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
const paise = (rupees: number) => Math.round(rupees * 100)
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
const minutesOf = (shop: z.infer<typeof shopSchema>) => {
  const found = shop.deliveryMinutes ?? Number(/\d+/.exec(shop.deliveryTime)?.[0] ?? 30)
  return Math.min(Math.max(Math.round(found), 5), 180)
}
const statusOf = (status: string) => (status === 'approved' || status === 'rejected' ? status : 'pending')
/** The price before the discount, or 0 when there is none. */
const mrpOf = (price: number, ...others: (number | null)[]) => {
  const highest = Math.max(0, ...others.map((other) => other ?? 0))
  return highest > price ? paise(highest) : 0
}
const skipped: string[] = []
/** A shop without a place on the map comes in switched off, at the middle of the others, until an admin sets its place. */
const placed = [...food.restaurants, ...grocery.stores].filter((shop) => shop.latitude !== null && shop.longitude !== null)
const middle = {
  latitude: placed.reduce((sum, shop) => sum + (shop.latitude ?? 0), 0) / (placed.length || 1),
  longitude: placed.reduce((sum, shop) => sum + (shop.longitude ?? 0), 0) / (placed.length || 1),
}
const placeOfShop = (shop: z.infer<typeof shopSchema>, what: string) => {
  if (shop.latitude !== null && shop.longitude !== null) return { hasPlace: true, latitude: shop.latitude, longitude: shop.longitude }
  skipped.push(`${what} "${shop.name}" has no place on the map: it was added switched off. Set its place in the admin panel.`)
  return { hasPlace: false, ...middle }
}
let copied = 0

/** With --photos: brings the picture behind a link into our file storage and gives its path. Otherwise the link. */
async function photo(link: string) {
  const at = link.indexOf(FILE_PREFIX)
  if (!photosFlag || at < 0) return link
  const filePath = link.slice(at).split('?')[0] ?? ''
  if (!placeOf(filePath)) return link
  if (await hasFile(filePath)) return filePath
  const local = photosFolder ? path.join(photosFolder, ...filePath.slice(FILE_PREFIX.length).split('/')) : undefined
  let bytes: Uint8Array | undefined = local ? await readFile(local).catch(() => undefined) : undefined
  if (!bytes && link.startsWith('https://')) {
    const answer = await fetch(link).catch(() => undefined)
    if (answer?.ok) bytes = new Uint8Array(await answer.arrayBuffer())
  }
  if (!bytes) {
    skipped.push(`photo ${filePath}: could not be read, the link is kept`)
    return link
  }
  copied++
  return keepFile(filePath, bytes)
}

/* ---------- Food ---------- */

// A category with a name that is already there is used as it is, so customers do not see "Chinese" twice.
const ownFoodCategories = new Set(food.categories.map(({ key }) => idOf('food-category', key)))
const sharedByName = new Map(
  (await db.foodCategory.findMany({ where: { restaurantId: null } }))
    .filter(({ id }) => !ownFoodCategories.has(id))
    .map(({ id, name }) => [name.trim().toLowerCase(), id])
)
const foodCategoryIds = new Map<string, string>()
for (const category of food.categories) {
  const same = sharedByName.get(category.name.trim().toLowerCase())
  if (same) {
    foodCategoryIds.set(category.key, same)
    continue
  }
  const id = idOf('food-category', category.key)
  const row = { name: category.name, image: await photo(category.image), isActive: category.isActive, sortOrder: Math.round(category.sortOrder) }
  await db.foodCategory.upsert({ where: { id }, create: { id, ...row }, update: row })
  foodCategoryIds.set(category.key, id)
}

const restaurantIds = new Set<string>()
for (const [i, shop] of food.restaurants.entries()) {
  const { hasPlace, latitude, longitude } = placeOfShop(shop, 'Restaurant')
  // Made-up: the real owner's name and number are not in the file.
  const phone = `90000${String(10000 + i)}`
  const ownerId = idOf('food-owner', shop.key)
  await db.account.upsert({ where: { id: ownerId }, create: { id: ownerId, phone, role: 'partner', name: `${shop.name} owner` }, update: {} })
  const days = shop.openDays.filter((day) => weekdays.includes(day))
  const slot = isTime(shop.open) && isTime(shop.close) ? [{ open: shop.open, close: shop.close }] : undefined
  const row = {
    name: shop.name,
    description: shop.description.slice(0, 500),
    ownerName: `${shop.name} owner`,
    phone,
    addressLine: shop.addressLine.slice(0, 200) || shop.area || shop.city,
    area: shop.area,
    city: shop.city || 'Indore',
    state: shop.state || 'Madhya Pradesh',
    pincode: /^[1-9]\d{5}$/.test(shop.pincode) ? shop.pincode : '452001',
    latitude,
    longitude,
    cuisines: shop.cuisines,
    isPureVeg: shop.isPureVeg,
    fssaiNumber: '00000000000000',
    coverImage: await photo(shop.coverImage),
    logo: await photo(shop.logo),
    prepMinutes: minutesOf(shop),
    openingHours: slot ? Object.fromEntries((days.length ? days : weekdays).map((day) => [day, slot])) : {},
    isAcceptingOrders: shop.isAcceptingOrders && hasPlace,
    isActive: shop.isActive && hasPlace,
    status: statusOf(shop.status),
    serviceRadiusKm: shop.serviceRadiusKm,
    commissionBps: Math.round((shop.commissionPercent ?? 0) * 100),
  }
  const id = idOf('food-restaurant', shop.key)
  await db.foodRestaurant.upsert({ where: { id }, create: { id, ownerId, ...row }, update: row })
  // The rating it came with, unless it has collected reviews here.
  const ratingCount = Math.round(shop.totalRatings)
  if (ratingCount > 0 && shop.rating > 0 && (await db.foodReview.count({ where: { restaurantId: id } })) === 0) {
    await db.foodRestaurant.update({ where: { id }, data: { ratingCount, ratingSum: Math.round(shop.rating * ratingCount) } })
  }
  restaurantIds.add(shop.key)
}

const foodTypes: Record<string, string> = { egg: 'egg', 'non-veg': 'non_veg', nonveg: 'non_veg', veg: 'veg' }
let dishes = 0
for (const item of food.items) {
  const categoryId = foodCategoryIds.get(item.categoryKey)
  if (!restaurantIds.has(item.shopKey) || !categoryId) {
    skipped.push(`dish "${item.name}": its restaurant or category was not added`)
    continue
  }
  const sizes = item.variants.filter((size) => size.name !== '')
  const row = {
    restaurantId: idOf('food-restaurant', item.shopKey),
    categoryId,
    name: item.name.slice(0, 120),
    description: item.description.slice(0, 500),
    image: await photo(item.image),
    pricePaise: paise(item.price),
    mrpPaise: sizes.length ? 0 : mrpOf(item.price, item.basePrice, item.mrp),
    foodType: foodTypes[item.foodType.toLowerCase()] ?? 'veg',
    isAvailable: item.isActive && item.isAvailable,
    isFreeDelivery: item.isFreeDelivery,
    isRecommended: item.isRecommended,
    inStore99: item.showIn99Store,
    minQuantity: Math.max(1, Math.round(item.minQuantity)),
    maxQuantity: Math.max(0, Math.round(item.maxQuantity)),
    packagingPaise: item.packaging ? paise(item.packaging.amount) : 0,
    packagingUnits: Math.max(1, Math.round(item.packaging?.units ?? 1)),
    approvalStatus: statusOf(item.approvalStatus),
  }
  const id = idOf('food-item', item.key)
  await db.foodItem.upsert({ where: { id }, create: { id, ...row }, update: row })
  for (const [sortOrder, size] of sizes.entries()) {
    const sizeId = idOf('food-variant', `${item.key}:${sortOrder}`)
    const sizeRow = { name: size.name.slice(0, 60), pricePaise: paise(size.price), sortOrder }
    await db.foodVariant.upsert({ where: { id: sizeId }, create: { id: sizeId, itemId: id, ...sizeRow }, update: sizeRow })
  }
  dishes++
}

/* ---------- Grocery ---------- */

for (const category of grocery.categories) {
  const row = { name: category.name, image: await photo(category.image), isActive: category.isActive, sortOrder: Math.round(category.sortOrder) }
  await db.groceryCategory.upsert({ where: { id: idOf('grocery-category', category.key) }, create: { id: idOf('grocery-category', category.key), ...row }, update: row })
}

const storeTypes = ['grocery', 'kirana', 'supermarket', 'pet', 'electronics', 'stationery', 'general']
const storeIds = new Set<string>()
for (const [i, shop] of grocery.stores.entries()) {
  // A store has no approval status here, so only approved ones come in.
  if (statusOf(shop.status) !== 'approved') {
    skipped.push(`store "${shop.name}": not approved`)
    continue
  }
  const { hasPlace, latitude, longitude } = placeOfShop(shop, 'Store')
  // Made-up, as for the restaurants. The owner logs in to the Vendor app with this number.
  const phone = `90001${String(10000 + i)}`
  const ownerId = idOf('grocery-owner', shop.key)
  await db.account.upsert({ where: { id: ownerId }, create: { id: ownerId, phone, role: 'partner', name: `${shop.name} owner` }, update: {} })
  const row = {
    name: shop.name,
    storeType: storeTypes.includes(shop.storeType) ? shop.storeType : 'grocery',
    ownerName: `${shop.name} owner`,
    phone,
    addressLine: shop.addressLine.slice(0, 200) || shop.area || shop.city,
    area: shop.area,
    city: shop.city || 'Indore',
    state: shop.state || 'Madhya Pradesh',
    pincode: /^[1-9]\d{5}$/.test(shop.pincode) ? shop.pincode : '452001',
    latitude,
    longitude,
    image: await photo(shop.coverImage),
    openTime: isTime(shop.open) && isTime(shop.close) ? shop.open : '',
    closeTime: isTime(shop.open) && isTime(shop.close) ? shop.close : '',
    deliveryMinutes: minutesOf(shop),
    serviceRadiusKm: shop.serviceRadiusKm,
    commissionBps: Math.round((shop.commissionPercent ?? 0) * 100),
    isAcceptingOrders: shop.isAcceptingOrders && hasPlace,
    isActive: shop.isActive && hasPlace,
  }
  const id = idOf('grocery-store', shop.key)
  await db.groceryStore.upsert({ where: { id }, create: { id, ownerId, ...row }, update: row })
  // Stores that came in before owners were made here. One that has an owner keeps it.
  await db.groceryStore.updateMany({ where: { id, ownerId: null }, data: { ownerId } })
  storeIds.add(shop.key)
}

const groceryCategories = new Set(grocery.categories.map(({ key }) => key))
let products = 0
for (const item of grocery.products) {
  if (!storeIds.has(item.shopKey) || !groceryCategories.has(item.categoryKey) || statusOf(item.approvalStatus) !== 'approved') {
    skipped.push(`product "${item.name}": its store or category was not added, or it is not approved`)
    continue
  }
  const row = {
    storeId: idOf('grocery-store', item.shopKey),
    categoryId: idOf('grocery-category', item.categoryKey),
    name: item.name.slice(0, 120),
    brand: item.brand.slice(0, 60),
    description: item.description.slice(0, 500),
    image: await photo(item.image),
    isAvailable: item.isActive && item.isAvailable,
  }
  const id = idOf('grocery-product', item.key)
  await db.groceryProduct.upsert({ where: { id }, create: { id, ...row }, update: row })

  const sizes = item.variants.filter((size) => size.name !== '')
  const packs = sizes.length
    ? sizes.map((size) => ({ label: size.name, pricePaise: paise(size.price), mrpPaise: mrpOf(size.price, size.mrp), stock: size.stock }))
    : [{ label: item.unitLabel || '1 pc', pricePaise: paise(item.price), mrpPaise: mrpOf(item.price, item.basePrice, item.mrp), stock: item.stock }]
  for (const [sortOrder, pack] of packs.entries()) {
    const packId = idOf('grocery-pack', `${item.key}:${sortOrder}`)
    const packRow = { ...pack, label: pack.label.slice(0, 40), stock: pack.stock === null ? null : Math.max(0, Math.round(pack.stock)), sortOrder }
    await db.groceryPack.upsert({ where: { id: packId }, create: { id: packId, productId: id, ...packRow }, update: packRow })
  }
  products++
}

console.log(`Food: ${restaurantIds.size} restaurants, ${food.categories.length} categories (${sharedByName.size ? [...foodCategoryIds.values()].filter((id) => !ownFoodCategories.has(id)).length : 0} were already there), ${dishes} dishes`)
console.log(`Grocery: ${storeIds.size} stores, ${grocery.categories.length} categories, ${products} products`)
if (photosFlag) console.log(`Photos copied into the file storage: ${copied}`)
if (skipped.length) console.log(`Notes:\n- ${skipped.join('\n- ')}`)
await db.$disconnect()
