import { FILE_PREFIX } from '@contracts/files'
import { db } from '../config/database'
import { hasFile, keepFile, placeOf } from '../core/media/files'

/**
 * Downloads the photos the database names but this PC does not have yet.
 *
 *   npm run files:pull -- <address that serves them>
 *
 * The address is where another copy of the storage is served, up to and including ".../files/public".
 * Use it after someone added photos on their PC, until the server keeps the files for everyone.
 */
const mirror = process.argv[2]?.replace(/\/$/, '')
if (!mirror?.startsWith('https://')) {
  console.error('Give the https address that serves the files: npm run files:pull -- https://…/files/public')
  process.exit(1)
}

const columns = await Promise.all([
  db.foodRestaurant.findMany({ select: { coverImage: true, logo: true } }),
  db.foodCategory.findMany({ select: { image: true } }),
  db.foodItem.findMany({ select: { image: true } }),
  db.foodBrand.findMany({ select: { logo: true } }),
  db.foodBanner.findMany({ select: { image: true } }),
  db.groceryStore.findMany({ select: { image: true } }),
  db.groceryCategory.findMany({ select: { image: true } }),
  db.groceryProduct.findMany({ select: { image: true } }),
  db.beautySalon.findMany({ select: { photos: true } }),
  db.beautyService.findMany({ select: { image: true } }),
  db.beautyStaff.findMany({ select: { photo: true } }),
  db.beautyPlan.findMany({ select: { image: true } }),
  db.beautyProduct.findMany({ select: { image: true } }),
  db.beautyCourse.findMany({ select: { image: true } }),
])
const paths = new Set(
  columns
    .flat()
    .flatMap((row): (string | string[])[] => Object.values(row))
    .flat()
    .filter((value) => value.startsWith(FILE_PREFIX) && placeOf(value))
)

let fetched = 0
const failed: string[] = []
for (const filePath of paths) {
  if (await hasFile(filePath)) continue
  const answer = await fetch(`${mirror}/${filePath.slice(FILE_PREFIX.length)}`).catch(() => undefined)
  if (!answer?.ok) {
    failed.push(filePath)
    continue
  }
  await keepFile(filePath, new Uint8Array(await answer.arrayBuffer()))
  fetched++
}
console.log(`${paths.size} photos in the database, ${fetched} downloaded, ${failed.length} not found`)
if (failed.length) console.log(`Not found:\n- ${failed.slice(0, 20).join('\n- ')}`)
await db.$disconnect()
