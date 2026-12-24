import { db } from '../../config/database'
import type { Prisma } from '../../generated/prisma/client'

type Entry = {
  accountId: string
  /** Below zero takes money from the balance. */
  amountPaise: number
  kind: string
  /** The same reference is booked only once. */
  reference: string
  note?: string
}

/** Changes a balance together with other work. Repeating it changes nothing. */
export async function postEntry(tx: Prisma.TransactionClient, entry: Entry) {
  if (entry.amountPaise === 0) return
  await tx.walletEntry.createMany({ data: [entry], skipDuplicates: true })
}

export async function balanceOf(accountId: string, client: Prisma.TransactionClient = db) {
  const { _sum } = await client.walletEntry.aggregate({ where: { accountId }, _sum: { amountPaise: true } })
  return _sum.amountPaise ?? 0
}

/** One use of a balance at a time, so two requests cannot both spend it. */
export const lockWallet = (tx: Prisma.TransactionClient, accountId: string) =>
  tx.$queryRaw`SELECT id FROM accounts WHERE id = ${accountId}::uuid FOR UPDATE`
