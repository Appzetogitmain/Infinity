import { z } from 'zod'
import { applicationStatuses } from '../partners'
import { bookingStates, membershipStates } from './index'
import { ownedVenueSchema } from './partner'
import { venueServiceSchema } from './services'

/** Contracts for the Fitness pages of the admin panel (M07). Money is whole paise; 1550 bps is 15.5%. */

/**
 * A gym partner with all there is to judge: its services, and the papers its owner sent at the sign-up of the Vendor app.
 * `signup` is null when the owner never sent papers.
 */
export const adminVenueSchema = ownedVenueSchema.extend({
  services: z.array(venueServiceSchema.pick({ service: true, isOn: true, approvalStatus: true, rejectionReason: true, commissionBps: true })),
  signup: z.object({ id: z.uuid(), status: z.enum(applicationStatuses) }).nullable(),
})
export type AdminVenueDto = z.infer<typeof adminVenueSchema>

export const rejectVenueSchema = z.object({ reason: z.string().trim().min(3, 'Enter a reason.').max(300) })
export const commissionSchema = z.object({ commissionBps: z.number().int().min(0).max(10_000) })
export const venueActiveSchema = z.object({ isActive: z.boolean() })

export const listBookingsSchema = z.object({ status: z.enum(bookingStates).optional() })
export const listMembershipsSchema = z.object({ status: z.enum(membershipStates).optional() })

/** Ends a membership with the unused days given back, whatever its plan says. For disputes. */
export const endMembershipSchema = z.object({ reason: z.string().trim().min(3, 'Enter a reason.').max(300) })

export const adminSummarySchema = z.object({
  venues: z.number().int(),
  waitingVenues: z.number().int(),
  /** Approved gym partners that switched on a service which nobody approved yet. */
  waitingServices: z.number().int(),
  activeMembers: z.number().int(),
  upcomingClasses: z.number().int(),
  upcomingBookings: z.number().int(),
  waitlisted: z.number().int(),
  /** Paid by customers less refunds, since the beginning. */
  salesPaise: z.number().int(),
})
export type AdminSummary = z.infer<typeof adminSummarySchema>

export const venueMoneySchema = z.object({
  venue: ownedVenueSchema.pick({ id: true, name: true, ownerName: true, phone: true, city: true }),
  earnedPaise: z.number().int(),
  commissionPaise: z.number().int(),
  paidPaise: z.number().int(),
  duePaise: z.number().int(),
})
export type VenueMoney = z.infer<typeof venueMoneySchema>

/** Writes down a payment that was already made by bank or UPI. No money moves here. */
export const recordPayoutSchema = z.object({
  amountPaise: z.number().int().min(100, 'Enter an amount.').max(2_000_000_000),
  reference: z.string().trim().min(3, 'Enter the bank or UPI reference.').max(80),
  note: z.string().trim().max(200).default(''),
})
export type RecordPayout = z.infer<typeof recordPayoutSchema>
