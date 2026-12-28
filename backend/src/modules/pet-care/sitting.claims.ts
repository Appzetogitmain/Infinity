import type { AnswerClaim, ClaimInput, SettleClaim } from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import { ApiError } from '@/utils/ApiError'
import { tellCustomer } from './notices'
import { partOf, vetBills } from './sitting.rules'
import { find, findOwn, lock, read, type Whose } from './sitting.service'
import { isJustOver, sittingStatus } from './sitting.view'

/** Something broke, or the sitter paid a vet. */

const MAX_CLAIMS = 20

type By = { accountId: string } & ({ customerId: string } | { providerId: string })
const whoseOf = (by: By): NonNullable<Whose> => ('customerId' in by ? { customerId: by.customerId } : { providerId: by.providerId })

/** A vet bill counts at once up to the limit of the owner. Above it the owner answers. Damage is settled by our team. */
export async function add(by: By, id: string, { kind, note, photos, amountPaise, sitterId }: ClaimInput) {
  const isOwner = 'customerId' in by
  const { order } = await (isOwner ? find(id, { customerId: by.customerId }) : findOwn(id, by.providerId))
  let isAgreed = false
  if (isOwner && kind === 'vet') throw ApiError.validation({ kind: 'Only the sitter adds a vet bill.' })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const status = sittingStatus(row)
    const isHere = ['checked_in', 'in_care', 'emergency', 'ready_for_pickup'].includes(status)
    if (!isHere && !(isOwner && isJustOver(row))) throw ApiError.conflict('This can only be reported during the sitting, or within a week after it.', 'TOO_LATE')
    const providerId = isOwner ? (sitterId ?? row.providerId) : by.providerId
    if (!row.sitterIds.includes(providerId) || (!isOwner && row.providerId !== providerId)) throw ApiError.validation({ sitterId: 'Choose a sitter who was there.' })
    if (row.claims.length >= MAX_CLAIMS) throw ApiError.conflict('There are too many claims here. Please report a problem to our team.', 'TOO_MANY_CLAIMS')
    isAgreed = kind === 'vet' && vetBills(row.claims, 'agreed', 'paid') + amountPaise <= row.vetLimitPaise
    await tx.petSittingClaim.create({ data: { orderId: id, providerId, kind, by: isOwner ? 'customer' : 'partner', note, photos, amountPaise, status: isAgreed ? 'agreed' : 'open' } })
  })
  if (!isOwner) tellCustomer(order.customerId, id, isAgreed ? 'There is a new bill for your sitting' : 'Your answer is needed about a claim', 'Open the app to see it.')
  return read(id, whoseOf(by))
}

/** The other side says yes or no. A yes to a vet bill puts it on the bill of the owner. */
export async function answer(by: By, id: string, claimId: string, { agree, answer: words }: AnswerClaim) {
  const isOwner = 'customerId' in by
  const { order } = await find(id, whoseOf(by))
  await db.$transaction(async (tx) => {
    const claim = (await lock(tx, id)).claims.find((one) => one.id === claimId && one.by === (isOwner ? 'partner' : 'customer') && (isOwner || one.providerId === by.providerId))
    if (!claim) throw ApiError.notFound('Claim')
    if (claim.status !== 'open') throw ApiError.conflict('This was already answered.', 'ALREADY_ANSWERED')
    await tx.petSittingClaim.update({ where: { id: claimId }, data: { status: agree ? 'agreed' : 'refused', answer: words } })
  })
  if (!isOwner) tellCustomer(order.customerId, id, 'Your sitter has answered your claim', 'Open the app to read it.')
  return read(id, whoseOf(by))
}

/** Our team decides. Money comes out of the part of the sitter, so it is never more than their visits were worth. */
export async function settle(staffId: string, id: string, claimId: string, { amountPaise, note }: SettleClaim) {
  const { order } = await find(id, null)
  await db.$transaction(async (tx) => {
    await lockWallet(tx, order.customerId)
    const row = await lock(tx, id)
    const claim = row.claims.find((one) => one.id === claimId)
    if (!claim) throw ApiError.notFound('Claim')
    if (['settled', 'closed', 'paid'].includes(claim.status)) throw ApiError.conflict('This claim is settled already.', 'ALREADY_SETTLED')
    if (claim.kind === 'vet' && amountPaise) throw ApiError.validation({ amountPaise: 'A vet bill is paid by the owner. Enter 0 to close it.' })
    const most = Math.max(0, partOf(row, claim.providerId))
    if (amountPaise > most) throw ApiError.validation({ amountPaise: `At most ₹${(most / 100).toFixed(2)}: that is what the visits done so far were worth.` })
    await tx.petSittingClaim.update({ where: { id: claimId }, data: { status: amountPaise ? 'settled' : 'closed', settledPaise: amountPaise, settledNote: note } })
    if (amountPaise) await postEntry(tx, { accountId: row.order.customerId, amountPaise, kind: 'refund', reference: `pet-refund:${id}:${claimId}` })
  })
  await recordAudit(staffId, 'pet-care.sitting.claim', 'order', id, { claimId, amountPaise, note })
  tellCustomer(order.customerId, id, 'Our team has decided about a claim', `Open the app to read it.${amountPaise ? ' The money is in your balance.' : ''}`)
  return read(id, null)
}
