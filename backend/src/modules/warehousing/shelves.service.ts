import type { ShelfDto, ShelfInput } from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { ApiError } from '@/utils/ApiError'
import { freeStock } from './stock'

/** Bins near the packing table. Refilling one is a normal move between two bins, so the total never changes. */

export async function list(warehouseId: string): Promise<ShelfDto[]> {
  const rows = await db.warehouseShelf.findMany({ where: { warehouseId }, include: { bin: true, product: true }, orderBy: { createdAt: 'asc' } })
  const productIds = rows.map(({ productId }) => productId)
  const [stock, free] = rows.length ? await Promise.all([db.warehouseStock.findMany({ where: { warehouseId, productId: { in: productIds }, state: 'good', quantity: { gt: 0 } } }), freeStock(db, productIds, [warehouseId])]) : [[], []]
  const shelves = new Set(rows.map(({ bin, productId }) => `${bin.code}:${productId}`))
  return rows.map(({ id, bin, binId, product, productId, refillAt, refillTo }) => {
    const quantity = stock.filter((one) => one.binId === binId && one.productId === productId).reduce((sum, one) => sum + one.quantity, 0)
    const [first] = quantity > refillAt ? [] : free.filter((one) => one.productId === productId && one.free > 0 && !shelves.has(`${one.bin}:${productId}`)).sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') || a.bin.localeCompare(b.bin))
    return {
      id, bin: bin.code, sku: product.sku, name: product.name, quantity, refillAt, refillTo, refill: first ? { stockId: first.stockId, fromBin: first.bin, quantity: Math.min(first.free, refillTo - quantity), isUrgent: quantity === 0 } : null,
    }
  }).sort((a, b) => Number(b.refill !== null) - Number(a.refill !== null) || a.bin.localeCompare(b.bin))
}

export async function save(warehouseId: string, { bin: code, sku, sellerId, refillAt, refillTo }: ShelfInput) {
  const [bin, products] = await Promise.all([
    db.warehouseBin.findFirst({ where: { warehouseId, code }, include: { zone: true } }),
    // Only goods of sellers who store something here.
    db.warehouseProduct.findMany({ where: { sku, seller: { contracts: { some: { warehouseId } } }, ...(sellerId ? { sellerId } : {}) }, include: { seller: true } }),
  ])
  if (!bin) throw ApiError.validation({ bin: `There is no bin ${code} here.` })
  if (!products.length) throw ApiError.validation({ sku: 'No seller here has this SKU.' })
  if (products.length > 1) {
    const here = await db.warehouseStock.findMany({ where: { warehouseId, productId: { in: products.map(({ id }) => id) }, quantity: { gt: 0 } } })
    const stored = products.filter(({ id }) => here.some(({ productId }) => productId === id))
    if (stored.length !== 1) throw ApiError.validation({ sku: 'Several sellers have this SKU. Keep their goods in normal bins.' })
    products.splice(0, products.length, ...stored)
  }
  const product = products[0]!
  if (!bin.zone.goods.includes(product.goodsType)) throw ApiError.validation({ bin: 'This bin does not accept these goods.' })
  await db.warehouseShelf.upsert({ where: { binId_productId: { binId: bin.id, productId: product.id } }, create: { warehouseId, binId: bin.id, productId: product.id, refillAt, refillTo }, update: { refillAt, refillTo } })
  return list(warehouseId)
}
export async function remove(warehouseId: string, id: string) {
  await db.warehouseShelf.deleteMany({ where: { id, warehouseId } })
  return list(warehouseId)
}
