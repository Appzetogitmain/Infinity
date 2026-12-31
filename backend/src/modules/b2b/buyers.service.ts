import { b2bAddressSchema, stateName, type B2bAddress, type B2bBuyer, type B2bBuyerInput, type B2bParty } from '@contracts/b2b'
import { db } from '@/config/database'
import type { B2bBuyer as BuyerRow } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings } from './catalog.service'

export const addressLine = ({ line, city, stateCode, pincode }: B2bAddress) => `${line}, ${city}, ${stateName(stateCode)} ${pincode}`

export const toBuyer = (row: BuyerRow): B2bBuyer => ({
  companyName: row.companyName,
  gstin: row.gstin,
  businessType: row.businessType,
  contactName: row.contactName,
  email: row.email,
  address: b2bAddressSchema.parse(row.address),
  status: row.status as B2bBuyer['status'],
  rejectionReason: row.rejectionReason,
})

export function buyerParty(row: BuyerRow): B2bParty {
  const address = b2bAddressSchema.parse(row.address)
  return { name: row.companyName, gstin: row.gstin, address: addressLine(address), stateCode: address.stateCode, phone: row.phone }
}

export async function myBuyer(accountId: string) {
  const row = await db.b2bBuyer.findUnique({ where: { accountId } })
  return row && toBuyer(row)
}

/** A new company name or GST number is looked at again. The rest changes at once. */
export async function saveBuyer({ id: accountId, phone }: { id: string; phone: string }, input: B2bBuyerInput) {
  const [before, { buyersNeedApproval }] = await Promise.all([db.b2bBuyer.findUnique({ where: { accountId } }), getSettings()])
  const isSame = before?.companyName === input.companyName && before.gstin === input.gstin
  const status = isSame && before.status === 'approved' ? 'approved' : buyersNeedApproval ? 'pending' : 'approved'
  const data = { ...input, phone, status, rejectionReason: '' }
  return toBuyer(await db.b2bBuyer.upsert({ where: { accountId }, create: { accountId, ...data }, update: data }))
}

/** Only a business an admin has checked can order or ask for quotations. */
export async function approvedBuyer(accountId: string) {
  const row = await db.b2bBuyer.findUnique({ where: { accountId } })
  if (!row) throw ApiError.conflict('Add your company details first.', 'BUYER_MISSING')
  if (row.status !== 'approved') throw ApiError.conflict('Your business is not approved yet.', 'BUYER_NOT_APPROVED')
  return row
}
