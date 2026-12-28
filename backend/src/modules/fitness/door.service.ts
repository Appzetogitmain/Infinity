import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import type { askEntryCodeSchema, EntryCode } from '@contracts/fitness'
import type { VisitDto } from '@contracts/fitness/partner'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import type { FitnessVisit } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import * as bookings from './bookings.service'
import * as memberships from './memberships.service'
import { dayIn, entryProblem, membershipProblem, startOfDay } from './rules'

/** The code at the entrance. The customer shows it, the partner types it. It works once and for a minute. */

const SECONDS = 60
const keyOf = (venueId: string, code: string) => `fitness:door:${venueId}:${code}`

const visitDto = ({ id, customerName, what, people, createdAt }: FitnessVisit): VisitDto => ({
  id, customerName, what, people, at: createdAt.toISOString(),
})

/** Refused with the reason when the customer could not come in now, so they read it before they reach the desk. */
async function venuesFor(customerId: string, { kind, id }: z.infer<typeof askEntryCodeSchema>) {
  if (kind === 'booking') {
    const { status, venue, startsAt, session, kind: type } = await bookings.get({ customerId }, id)
    if (status !== 'confirmed') throw ApiError.conflict(status === 'checked_in' ? 'This booking was already used.' : 'This booking is not confirmed.', 'NOT_CONFIRMED')
    const start = new Date(startsAt)
    const problem = entryProblem({ kind: type, category: session?.category, startsAt: start, endsAt: new Date(start.getTime() + (session?.lengthMinutes ?? 24 * 60) * 60_000) }, new Date())
    if (problem) throw ApiError.conflict(problem, 'NOT_NOW')
    return [venue.id]
  }
  const { status, venue, rules, startDay, endDay, freeze, closure } = await memberships.get({ customerId }, id)
  if (status !== 'active' && status !== 'frozen') throw ApiError.conflict('This membership is not active.', 'NOT_ACTIVE')
  const problem = membershipProblem({ startDay, endDay, frozenDays: 0, freezeFrom: freeze?.from ?? null, freezeTo: freeze?.to ?? null, closed: closure ? [closure] : [] }, dayIn(new Date()))
  if (problem) throw ApiError.conflict(problem, 'NOT_NOW')
  return [venue.id, ...rules.branches]
}

/** Codes live in Redis only. Without it the partner can still let a member in by name. */
const noCodes = () => {
  throw new ApiError(503, 'Entry codes do not work at the moment. Ask the desk to check you in by your name.', 'NO_CODE')
}

export async function entryCode(customerId: string, ask: z.infer<typeof askEntryCodeSchema>): Promise<EntryCode> {
  const [venueId = '', ...branches] = await venuesFor(customerId, ask)
  for (let tries = 0; tries < 5; tries++) {
    const code = String(randomInt(1_000_000)).padStart(6, '0')
    // NX: a code that someone else holds at this door is never given twice.
    if (await redis.set(keyOf(venueId, code), `${ask.kind}:${ask.id}`, 'EX', SECONDS, 'NX').catch(noCodes)) {
      // The other branches take the same code. One that is taken there belongs to someone else and stays theirs.
      for (const branch of branches) await redis.set(keyOf(branch, code), `${ask.kind}:${ask.id}`, 'EX', SECONDS, 'NX')
      return { code, expiresInSeconds: SECONDS }
    }
  }
  throw new ApiError(503, 'Could not make a code. Please try again.', 'NO_CODE')
}

export async function checkIn(venueId: string, partnerId: string, code: string) {
  const found = await redis.getdel(keyOf(venueId, code)).catch(noCodes)
  if (!found) throw new ApiError(400, 'This code is wrong or too old. Ask for the code that shows now.', 'CODE_WRONG')
  const [kind, id = ''] = found.split(':')
  return visitDto(kind === 'booking' ? await bookings.checkIn({ venueId }, id, partnerId) : await memberships.checkIn(venueId, id))
}

/** The partner ticks someone off in the list of the class. */
export const markPresent = async (scope: bookings.Scope, partnerId: string, id: string) =>
  visitDto(await bookings.checkIn(scope, id, partnerId, true))

export const visitsToday = async (venueId: string) =>
  (
    await db.fitnessVisit.findMany({
      where: { venueId, createdAt: { gte: startOfDay(dayIn(new Date())) } }, orderBy: { createdAt: 'desc' }, take: 500,
    })
  ).map(visitDto)
