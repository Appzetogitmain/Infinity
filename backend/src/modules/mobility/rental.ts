import type { RentalBill, RentalPackage, RentalState } from '@contracts/mobility'

/** The rules of self-drive rental, without database or clock. Whole paise. */
export const rentalFlow = {
  initial: 'pending',
  transitions: {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['handed_over', 'cancelled'],
    handed_over: ['end_requested', 'completed'],
    end_requested: ['completed'],
    completed: [],
    cancelled: [],
  },
} as const satisfies { initial: RentalState; transitions: Record<RentalState, readonly RentalState[]> }

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** Coming back this late is not an extra hour yet. */
const GRACE = 15 * MINUTE
const share = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

export const returnTime = (pickupAt: Date, { hours }: RentalPackage) => new Date(pickupAt.getTime() + hours * HOUR)
export const advanceFor = ({ pricePaise }: RentalPackage, advanceBps: number) => share(pricePaise, advanceBps)

/** What a booking costs when the vehicle is kept longer than the package. Every started extra hour counts. */
export function bookedPrice(chosen: RentalPackage, pickupAt: Date, returnAt: Date) {
  const extraHours = Math.max(0, Math.ceil((returnAt.getTime() - returnTime(pickupAt, chosen).getTime()) / HOUR))
  return chosen.pricePaise + extraHours * chosen.extraHourPaise
}

type Used = { handedOverAt: Date; returnedAt: Date; meterStart: number; meterEnd: number }
/** The package, every started extra hour and every extra kilometre. The clock starts at the handover. */
export function rentalBill(chosen: RentalPackage, { handedOverAt, returnedAt, meterStart, meterEnd }: Used): RentalBill {
  const late = returnedAt.getTime() - returnTime(handedOverAt, chosen).getTime()
  const extraHours = late > GRACE ? Math.ceil(late / HOUR) : 0
  const drivenKm = Math.max(0, meterEnd - meterStart)
  const extraKm = chosen.includedKm ? Math.max(0, drivenKm - chosen.includedKm) : 0
  const extraHoursPaise = extraHours * chosen.extraHourPaise
  const extraKmPaise = extraKm * chosen.extraKmPaise
  return {
    packagePaise: chosen.pricePaise, extraHours, extraHoursPaise, drivenKm, extraKm, extraKmPaise,
    totalPaise: chosen.pricePaise + extraHoursPaise + extraKmPaise,
  }
}

type Policy = { freeCancelHours: number; cancelFeeBps: number }
/** What goes back when a customer cancels: everything early enough, less the fee after that. */
export function cancelRefund(paidPaise: number, pickupAt: Date, { freeCancelHours, cancelFeeBps }: Policy, now: Date) {
  const isEarly = pickupAt.getTime() - now.getTime() >= freeCancelHours * HOUR
  return isEarly ? paidPaise : paidPaise - share(paidPaise, cancelFeeBps)
}
