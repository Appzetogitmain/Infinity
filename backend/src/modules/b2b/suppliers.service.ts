import {
  b2bAddressSchema,
  type B2bEarnings,
  type B2bListingInput,
  type B2bSupplierInput,
  type B2bSupplierMe,
} from '@contracts/b2b'
import { db } from '@/config/database'
import { env } from '@/config/env'
import { saveFile } from '@/core/media/files'
import { signup } from '@/core/partners-kyc/partners.service'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { open, seal } from '@/core/settings/secret-box'
import type { B2bSupplier } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { DAY_MS } from './b2b.rules'
import { getSettings, productInclude, ratingOf, toOwnProduct } from './catalog.service'

type Account = { id: string; phone: string }

/** The supplier behind a partner account. Made when a partner whose sign-up was approved first opens the app. */
export async function supplierOf(account: Account): Promise<B2bSupplier> {
  const mine = await db.b2bSupplier.findUnique({ where: { accountId: account.id } })
  if (mine) return mine
  const { applications, profile, documents } = await signup(account.id)
  const application = applications.find(({ service }) => service === 'b2b')
  if (application?.status !== 'approved') throw new ApiError(403, 'Your sign-up for B2B Supply is not approved yet.', 'NOT_APPROVED')
  const gstin = documents.find(({ key, status }) => key === 'gst' && status === 'approved')?.number ?? ''
  const address = b2bAddressSchema.safeParse({ line: profile?.addressLine, city: profile?.city, pincode: profile?.pincode, stateCode: gstin.slice(0, 2) })
  const data = {
    phone: account.phone,
    name: application.businessName,
    about: application.about,
    gstin,
    ...(address.success ? { address: address.data, city: address.data.city } : {}),
  }
  return db.b2bSupplier.upsert({ where: { accountId: account.id }, create: { accountId: account.id, ...data }, update: {} })
}

/** For everything that changes something: a supplier who is switched off can only look. */
export async function activeSupplier(account: Account) {
  const row = await supplierOf(account)
  if (!row.isActive) throw new ApiError(403, 'Your account is switched off. Please contact support.', 'SWITCHED_OFF')
  return row
}

export async function me(account: Account): Promise<B2bSupplierMe> {
  const row = await supplierOf(account)
  const supplierId = row.id
  const [balancePaise, stocks, purchases, newOrders, toDispatch, rfqs, sales] = await Promise.all([
    balanceOf(account.id),
    db.b2bProduct.findMany({ where: { supplierId }, select: { stock: true, moq: true, isActive: true } }),
    db.b2bPurchase.findMany({ where: { supplierId, order: { status: { in: ['accepted', 'arrived'] } } }, select: { advancePaise: true, paidPaise: true, order: { select: { status: true } } } }),
    db.b2bOrder.count({ where: { supplierId, order: { status: 'placed' } } }),
    db.b2bOrder.count({ where: { supplierId, paidAt: { not: null }, order: { status: { in: ['accepted', 'packed'] } } } }),
    db.b2bRfqSupplier.count({ where: { supplierId, isDeclined: false, rfq: { status: 'open', closesAt: { gt: new Date() }, quotes: { none: { supplierId } } } } }),
    db.b2bOrder.findMany({ where: { supplierId, paidAt: { gte: new Date(Date.now() - 30 * DAY_MS) }, order: { status: { not: 'cancelled' } } }, select: { order: { select: { totalPaise: true } } } }),
  ])
  return {
    id: row.id,
    name: row.name,
    about: row.about,
    logo: row.logo,
    gstin: row.gstin,
    address: row.address === null ? null : b2bAddressSchema.parse(row.address),
    isActive: row.isActive,
    rating: ratingOf(row),
    ratingCount: row.ratingCount,
    balancePaise,
    counts: {
      products: stocks.length,
      newOrders,
      toDispatch,
      rfqs,
      lowStock: stocks.filter(({ isActive, stock, moq }) => isActive && stock < moq).length,
      toPrice: stocks.filter(({ isActive, stock }) => !isActive && stock > 0).length,
      // Goods to confirm, or an advance to pay.
      purchases: purchases.filter(({ order, advancePaise, paidPaise }) => order.status === 'arrived' || paidPaise < advancePaise).length,
    },
    monthSalesPaise: sales.reduce((sum, { order }) => sum + Number(order.totalPaise), 0),
  }
}

export async function saveMe(account: Account, input: B2bSupplierInput) {
  const row = await activeSupplier(account)
  // An admin has checked this number, and it is on every invoice.
  if (row.gstin && row.gstin !== input.gstin) throw ApiError.validation({ gstin: 'Your GST number is approved. Ask support to change it.' })
  await db.b2bSupplier.update({ where: { id: row.id }, data: { ...input, city: input.address.city } })
  return me(account)
}

/** What the first bytes say the file is. Its name and type can say anything. */
function photoEnding(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return '.jpg'
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png'
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return '.webp'
  return undefined
}
export async function savePhoto(bytes: Buffer) {
  const ending = photoEnding(bytes)
  if (!ending) throw ApiError.validation({ file: 'Choose a JPG, PNG or WebP photo.' })
  return { path: await saveFile('b2b/products', bytes, ending) }
}

/* ---------- Products ---------- */

export const products = async (supplierId: string) =>
  (await db.b2bProduct.findMany({ where: { supplierId }, include: productInclude(), orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwnProduct)

async function own(supplierId: string, id: string) {
  const row = await db.b2bProduct.findFirst({ where: { id, supplierId }, include: productInclude() })
  if (!row) throw ApiError.notFound('Product')
  return toOwnProduct(row)
}

/** The supplier sets the price, the minimum order and whether buyers see it. The goods stay as Infinity describes them. */
export async function saveListing(supplier: B2bSupplier, id: string, input: B2bListingInput) {
  const { stock, unit } = await own(supplier.id, id)
  if (input.isActive && input.moq > stock) throw ApiError.validation({ moq: `You have ${stock} ${unit}. The minimum order cannot be higher.` })
  await db.b2bProduct.update({ where: { id, supplierId: supplier.id }, data: input })
  return own(supplier.id, id)
}

/* ---------- Money ---------- */

function encryptionKey() {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Withdrawals are not available yet.', 'NO_ENCRYPTION_KEY')
  return env.ENCRYPTION_KEY
}
export const readPayTo = (sealed: string) => open(sealed, encryptionKey())

function titleOf(kind: string, note: string, amountPaise: number) {
  if (kind === 'b2b.order') return `Order ${note}`
  const what = kind === 'b2b.purchase' ? `Purchase ${note}` : 'Withdrawal'
  return amountPaise < 0 ? what : `${what} returned`
}

/** One balance for all services of a partner. Only what B2B booked is listed here. */
export async function earnings(account: Account): Promise<B2bEarnings> {
  const { id: supplierId } = await supplierOf(account)
  const [{ minWithdrawalPaise }, balancePaise, entries, withdrawals] = await Promise.all([
    getSettings(),
    balanceOf(account.id),
    db.walletEntry.findMany({ where: { accountId: account.id, kind: { in: ['b2b.order', 'b2b.purchase', 'b2b.withdrawal'] } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.b2bWithdrawal.findMany({ where: { supplierId }, orderBy: { createdAt: 'desc' }, take: 50 }),
  ])
  return {
    balancePaise,
    minWithdrawalPaise,
    entries: entries.map(({ id, amountPaise, kind, note, createdAt }) => ({
      id, amountPaise, title: titleOf(kind, note, amountPaise), createdAt: createdAt.toISOString(),
    })),
    withdrawals: withdrawals.map(({ id, amountPaise, status, note, createdAt }) => ({
      id, amountPaise, status: status as B2bEarnings['withdrawals'][number]['status'], note, createdAt: createdAt.toISOString(),
    })),
  }
}

/** The money leaves the balance at once, so it cannot be asked for twice. A refusal puts it back. */
export async function withdraw(account: Account, amountPaise: number, payTo: string) {
  const [{ id: supplierId }, { minWithdrawalPaise }] = await Promise.all([activeSupplier(account), getSettings()])
  if (amountPaise < minWithdrawalPaise) throw ApiError.validation({ amountPaise: `Ask for at least Rs ${minWithdrawalPaise / 100}.` })
  await db.$transaction(async (tx) => {
    await lockWallet(tx, account.id)
    if ((await balanceOf(account.id, tx)) < amountPaise) throw ApiError.conflict('Your balance is too low.', 'BALANCE_TOO_LOW')
    const { id } = await tx.b2bWithdrawal.create({ data: { supplierId, amountPaise, payTo: seal(payTo, encryptionKey()) } })
    await postEntry(tx, { accountId: account.id, amountPaise: -amountPaise, kind: 'b2b.withdrawal', reference: `b2b:withdrawal:${id}` })
  })
  return earnings(account)
}
