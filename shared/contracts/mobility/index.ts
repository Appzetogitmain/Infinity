import { z } from 'zod'
import { locationSchema, phoneSchema } from '../accounts'
import { paiseSchema } from '../orders'
import { imageSchema } from '../files'

/** Contracts for Mobility & Transport (M01). Money is whole paise; percentages are bps: 1550 is 15.5%. */
const price = paiseSchema.max(100_000_000, 'This price is too high.')
const bps = z.number().int().min(0).max(10_000)
const text = (max: number) => z.string().trim().max(max)
const reasons = z.array(text(80).min(2)).min(1, 'Add at least one.').max(20)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 09:30.')

/* ---------- Rides ---------- */

/**
 * `scheduled` is the first status of every ride. A ride for now leaves it at once.
 * `arriving`: the driver waits at the pickup. `arrived`: the drop is reached.
 */
export const rideStates = [
  'scheduled',
  'searching',
  'accepted',
  'arriving',
  'started',
  'arrived',
  'completed',
  'cancelled',
] as const
export type RideState = (typeof rideStates)[number]

export const rideServices = ['ride', 'parcel', 'outstation'] as const
export type RideService = (typeof rideServices)[number]
export const ridePaymentMethods = ['cash', 'online'] as const
export type RidePaymentMethod = (typeof ridePaymentMethods)[number]
/** Which picture a vehicle has on the map and in lists without a photo. */
export const vehicleKinds = ['bike', 'auto', 'car'] as const
export type VehicleKind = (typeof vehicleKinds)[number]
const kind = z.enum(vehicleKinds).default('car')

/* ---------- Fares (admin) ---------- */

/** Either a share of the fare or a fixed amount. */
export const chargeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('percent'), bps }),
  z.object({ type: z.literal('flat'), paise: price }),
])
export type Charge = z.infer<typeof chargeSchema>
const noCharge = { type: 'flat', paise: 0 } as const

export const outstationRatesSchema = z.object({
  basePaise: price,
  includedKm: z.number().min(0).max(1000),
  perKmPaise: price,
  /** A round trip is billed for at least this many km for each day away. */
  minKmPerDay: z.number().min(0).max(1000).default(0),
  /** Food and stay of the driver, for each day of a round trip. */
  driverPerDayPaise: price.default(0),
  /** Kept from an outstation trip. Without it, the commission of the fare is kept, as on a city ride. */
  commission: chargeSchema.optional(),
})

export const fareRuleSchema = z.object({
  /** One line the passenger reads under the vehicle, such as "Quick rides for one". */
  description: text(80).default(''),
  basePaise: price,
  /** Kilometres the base price covers. Within them neither distance nor time is charged. */
  includedKm: z.number().min(0).max(1000).default(0),
  perKmPaise: price.default(0),
  perMinutePaise: price.default(0),
  taxBps: bps.default(0),
  /** Added to the bill of the passenger. */
  platformFee: chargeSchema.default(noCharge),
  /** Kept from the earnings of the driver. */
  commission: chargeSchema.default(noCharge),
  waitingPerMinutePaise: price.default(0),
  freeWaitingMinutes: z.number().int().min(0).max(120).default(3),
  /** Used in a zone with surge switched on, outside every surge slot. */
  flatSurgePaise: price.default(0),
  paymentMethods: z.array(z.enum(ridePaymentMethods)).min(1, 'Choose a payment method.').default(['cash']),
  cancellation: z
    .object({
      isEnabled: z.boolean().default(false),
      /** Free for this long after a driver accepts. */
      freeMinutes: z.number().int().min(0).max(60).default(2),
      charge: chargeSchema.default(noCharge),
      afterAccept: z.boolean().default(true),
      afterReached: z.boolean().default(true),
      /** 0 is no limit. */
      maxPaise: price.default(0),
    })
    .prefault({}),
  /** Null: this vehicle makes no outstation trips. */
  outstation: outstationRatesSchema.nullable().default(null),
})
export type FareRule = z.infer<typeof fareRuleSchema>

export const surgeSlotInputSchema = z.object({
  name: text(60).default(''),
  zoneIds: z.array(z.uuid()).min(1, 'Choose a zone.'),
  /** Empty is every vehicle. */
  vehicleTypeIds: z.array(z.uuid()).default([]),
  /** 0 is Sunday. */
  days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose a day.'),
  /** An end at or before the start runs past midnight. */
  startTime: time,
  endTime: time,
  bps: bps.min(1, 'Enter a percentage.'),
  isActive: z.boolean().default(true),
})
export type SurgeSlotInput = z.infer<typeof surgeSlotInputSchema>

/** The fare a passenger sees. The lines always add up to `totalPaise`. */
export const fareLinesSchema = z.object({
  basePaise: price,
  distancePaise: price,
  timePaise: price,
  taxPaise: price,
  platformFeePaise: price,
  /** Rounding to a whole rupee. Can be below zero. */
  roundOffPaise: z.number().int(),
  surgePaise: price,
  goodsPaise: price,
  driverAllowancePaise: price,
  airportPaise: price,
  /** What the passenger moved the price by before booking. Can be below zero. */
  offeredPaise: z.number().int().default(0),
  totalPaise: price,
})
export type FareLines = z.infer<typeof fareLinesSchema>

/* ---------- Booking ---------- */

const placeSchema = locationSchema.extend({ address: text(300).min(1, 'Choose a place.') })
export type Place = z.infer<typeof placeSchema>

export const outstationTripSchema = z
  .object({
    tripType: z.enum(['one_way', 'round_trip']),
    returnAt: z.iso.datetime().nullable().default(null),
    passengers: z.number().int().min(1).max(12).default(1),
  })
  .refine((trip) => trip.tripType === 'one_way' || trip.returnAt, {
    path: ['returnAt'],
    message: 'Choose when you want to come back.',
  })

export const parcelSchema = z.object({
  senderName: text(60).min(2, 'Enter the name of the sender.'),
  senderPhone: phoneSchema,
  receiverName: text(60).min(2, 'Enter the name of the receiver.'),
  receiverPhone: phoneSchema,
  goodsTypeId: z.uuid(),
  weightSlotId: z.uuid().nullable().default(null),
  payer: z.enum(['sender', 'receiver']).default('sender'),
  note: text(300).default(''),
})

const tripSchema = z.object({
  service: z.enum(rideServices).default('ride'),
  pickup: placeSchema,
  drop: placeSchema,
  stops: z.array(placeSchema).max(3).default([]),
  /** Empty is now. */
  scheduledFor: z.iso.datetime().nullable().default(null),
  outstation: outstationTripSchema.nullable().default(null),
})

export const quoteRideSchema = tripSchema.extend({
  promoCode: z.string().trim().toUpperCase().max(20).default(''),
})
export type QuoteRide = z.infer<typeof quoteRideSchema>

export const bookRideSchema = tripSchema.extend({
  vehicleTypeId: z.uuid(),
  paymentMethod: z.enum(ridePaymentMethods).default('cash'),
  parcel: parcelSchema.nullable().default(null),
  promoCode: z.string().trim().toUpperCase().max(20).default(''),
  insurancePlanId: z.uuid().nullable().default(null),
  /** The fare the passenger chose within the price range of the quote. Null takes the normal fare. */
  offeredFarePaise: price.nullable().default(null),
  /** What the passenger saw. A different price is refused, so nobody is charged a surprise. */
  expectedTotalPaise: price,
})
export type BookRide = z.infer<typeof bookRideSchema>

/** How far a passenger can move the fare, and in which steps. */
export const priceRangeSchema = z.object({ minPaise: price, maxPaise: price, stepPaise: price })
export type PriceRange = z.infer<typeof priceRangeSchema>

/** A vehicle that can be booked from a place. */
export const vehicleNearSchema = z.object({
  vehicleTypeId: z.uuid(),
  name: z.string(),
  seats: z.number().int(),
  imageUrl: z.string(),
  description: z.string().default(''),
  kind,
  /** How long the nearest free driver needs. Null when none is near. */
  etaMinutes: z.number().int().nullable().default(null),
})
export type VehicleNear = z.infer<typeof vehicleNearSchema>

export const rideQuoteSchema = z.object({
  distanceMeters: z.number().int(),
  durationMinutes: z.number().int(),
  /** The way by road in Google's encoding. Empty when it is not known. */
  polyline: z.string().default(''),
  vehicles: z.array(
    vehicleNearSchema.extend({
      fare: fareLinesSchema,
      /** What the promo code takes off this vehicle. */
      discountPaise: price,
      paymentMethods: z.array(z.enum(ridePaymentMethods)),
      /** Null when the price is fixed, such as with a promo code. */
      priceRange: priceRangeSchema.nullable().default(null),
    })
  ),
})
export type RideQuote = z.infer<typeof rideQuoteSchema>

/* ---------- Catalogue (admin) ---------- */

const activeQuery = { isActive: z.boolean().default(true) }

export const cityInputSchema = locationSchema.extend({ name: text(80).min(2, 'Enter the city.'), ...activeQuery })
export type CityInput = z.infer<typeof cityInputSchema>
export type CityDto = CityInput & { id: string }
export const citySchema = cityInputSchema.extend({ id: z.uuid() })

export const zoneInputSchema = z.object({
  cityId: z.uuid(),
  name: text(80).min(2, 'Enter a name.'),
  polygon: z.array(locationSchema).min(3, 'Mark at least 3 corners.').max(200),
  isSurgeOn: z.boolean().default(false),
  maxOutstationKm: z.number().int().min(1).max(5000).nullable().default(null),
  /** An airport or a station inside a normal zone. Trips from and to it cost the fee more. */
  isAirport: z.boolean().default(false),
  airportFeePaise: price.default(0),
  ...activeQuery,
})
export type ZoneInput = z.infer<typeof zoneInputSchema>
export type ZoneDto = ZoneInput & { id: string }
export const zoneSchema = zoneInputSchema.extend({ id: z.uuid() })

/** Outstation uses the vehicles and the fare rule of "ride". */
export const fareServices = ['ride', 'parcel'] as const
export const vehicleTypeInputSchema = z.object({
  name: text(40).min(2, 'Enter a name.'),
  services: z.array(z.enum(fareServices)).min(1, 'Choose rides, parcels or both.'),
  driverVehicles: z
    .array(z.enum(['bicycle', 'scooter', 'motorcycle', 'auto', 'car']))
    .min(1, 'Choose which driver vehicles can take it.'),
  seats: z.number().int().min(0).max(60).default(1),
  imageUrl: imageSchema.default(''),
  sortOrder: z.number().int().min(0).max(999).default(0),
  /** A driver can ask for this much more, or a multiple of it, up to the maximum. 0: no bidding. */
  bidStepPaise: price.default(0),
  bidMaxPaise: price.default(0),
  ...activeQuery,
})
export type VehicleTypeInput = z.infer<typeof vehicleTypeInputSchema>
export type VehicleTypeDto = VehicleTypeInput & { id: string }
export const vehicleTypeSchema = vehicleTypeInputSchema.extend({ id: z.uuid() })

export const fareInputSchema = z.object({
  vehicleTypeId: z.uuid(),
  cityId: z.uuid(),
  /** Null is the whole city. */
  zoneId: z.uuid().nullable().default(null),
  service: z.enum(fareServices),
  rule: fareRuleSchema,
  ...activeQuery,
})
export type FareInput = z.infer<typeof fareInputSchema>
export type FareDto = FareInput & { id: string }
export type SurgeSlotDto = SurgeSlotInput & { id: string }
export const fareSchema = fareInputSchema.extend({ id: z.uuid() })
export const surgeSlotSchema = surgeSlotInputSchema.extend({ id: z.uuid() })

export const goodsTypeInputSchema = z.object({
  name: text(60).min(2, 'Enter a name.'),
  /** The price is added to the fare. Without slots the weight is not asked. */
  weightSlots: z
    .array(z.object({ id: z.uuid(), label: text(40).min(1, 'Enter the weight.'), pricePaise: price }))
    .max(20)
    .default([]),
  ...activeQuery,
})
export type GoodsTypeInput = z.infer<typeof goodsTypeInputSchema>
export type GoodsTypeDto = GoodsTypeInput & { id: string }
export const goodsTypeSchema = goodsTypeInputSchema.extend({ id: z.uuid() })

/** What the ride page of the Customer app opens. "bike" is a normal ride with a bike chosen. */
export const taxiShortcuts = ['ride', 'bike', 'parcel', 'outstation', 'rental'] as const
export type TaxiShortcut = (typeof taxiShortcuts)[number]
export const taxiBannerSchema = z.object({
  title: text(40).default(''),
  highlight: text(40).default(''),
  text: text(120).default(''),
  /** Fills the whole banner, without the words. */
  imageUrl: imageSchema.default(''),
  opens: z.enum(taxiShortcuts).default('ride'),
})
export type TaxiBanner = z.infer<typeof taxiBannerSchema>
const quickMessages = z.array(text(80).min(2)).max(10)

/** How drivers are looked for. The defaults are those of the team's existing taxi product. */
export const taxiSettingsSchema = z
  .object({
    /** The search starts this near and grows to the maximum. */
    searchRadiusKm: z.number().min(0.5).max(50).default(5),
    maxRadiusKm: z.number().min(0.5).max(100).default(15),
    expandSeconds: z.number().int().min(0).max(600).default(45),
    /** This many of the nearest drivers are asked at once. */
    driversPerRound: z.number().int().min(1).max(20).default(3),
    answerSeconds: z.number().int().min(10).max(120).default(30),
    maxSearchSeconds: z.number().int().min(60).max(1800).default(300),
    /** A driver who owes more than this from cash rides gets no new rides. 0 is no limit. */
    maxDriverDebtPaise: price.default(0),
    /** The most a customer can add to find a driver faster, as a share of the fare. */
    maxBoostBps: bps.default(5_000),
    customerCancelReasons: reasons.default(['Driver is too far', 'Booked by mistake', 'Plans have changed', 'Driver asked me to cancel']),
    driverCancelReasons: reasons.default(['Customer does not answer', 'Vehicle problem', 'Wrong pickup place', 'Too many people or bags']),
    ticketCategories: reasons.default(['Fare or payment', 'Driver or customer', 'Lost item', 'Safety', 'App problem', 'Other']),
    emergencyNumber: z.string().regex(/^\d{3,13}$/, 'Enter only digits.').default('112'),
    /** "Set a price that works for you": how far a passenger can move the fare before booking. */
    ownPrice: z
      .object({
        isEnabled: z.boolean().default(true),
        lowerBps: bps.default(1_000),
        higherBps: bps.default(2_000),
        stepPaise: price.min(100, 'Use at least Rs 1.').default(1_000),
      })
      .prefault({}),
    /** What the ride page of the Customer app shows. */
    services: z
      .object({
        bike: z.boolean().default(true),
        parcel: z.boolean().default(true),
        outstation: z.boolean().default(true),
        rental: z.boolean().default(true),
      })
      .prefault({}),
    /** Slides on that page. Empty: the app shows its own. */
    banners: z.array(taxiBannerSchema).max(8).default([]),
    customerQuickMessages: quickMessages.default(['I am at the pickup point', 'I will be there in 2 minutes', 'Where are you?', 'Please call me']),
    driverQuickMessages: quickMessages.default(['I am on the way', 'I have reached the pickup point', 'Stuck in traffic, 5 minutes', 'Please share your exact location']),
    /** Paid once to both people, after the invited one has finished this many rides. */
    referral: z
      .object({
        isEnabled: z.boolean().default(false),
        rides: z.number().int().min(1).max(100).default(1),
        referrerPaise: price.default(0),
        invitedPaise: price.default(0),
        /** 0 is no limit. */
        maxRewards: z.number().int().min(0).max(10_000).default(0),
      })
      .prefault({}),
  })
  .strict()
  .refine((s) => s.maxRadiusKm >= s.searchRadiusKm, {
    path: ['maxRadiusKm'],
    message: 'The maximum must be at least the first radius.',
  })
export type TaxiSettings = z.infer<typeof taxiSettingsSchema>

/* ---------- Following a ride ---------- */

export const rideBidSchema = z.object({
  driverId: z.uuid(),
  name: z.string(),
  vehicleNumber: z.string(),
  rating: z.number().nullable(),
  metersToPickup: z.number().int(),
  totalPaise: price,
  expiresAt: z.iso.datetime(),
})

export const rideSchema = z.object({
  id: z.uuid(),
  service: z.enum(rideServices),
  status: z.enum(rideStates),
  vehicle: z.string(),
  vehicleTypeId: z.uuid().nullable().default(null),
  vehicleKind: kind,
  vehicleImageUrl: z.string().default(''),
  pickup: placeSchema,
  drop: placeSchema,
  stops: z.array(placeSchema),
  distanceMeters: z.number().int(),
  durationMinutes: z.number().int(),
  fare: fareLinesSchema,
  waitingPaise: price,
  duePaise: price,
  boostPaise: price,
  tipPaise: price,
  discountPaise: price,
  insurancePaise: price,
  insurance: z.string(),
  totalPaise: price,
  /** The driver and the admin see what the driver earns. */
  driverPaise: price.nullable(),
  paymentMethod: z.enum(ridePaymentMethods),
  paymentStatus: z.enum(['pending', 'paid']),
  outstation: z.object({ days: z.number().int(), returnAt: z.string().nullable(), passengers: z.number().int() }).nullable(),
  parcel: parcelSchema.extend({ goods: z.string(), weight: z.string() }).nullable(),
  /** Only the customer sees these codes. */
  startOtp: z.string().nullable(),
  dropOtp: z.string().nullable(),
  customer: z.object({ name: z.string(), phone: z.string().nullable() }),
  driver: z
    .object({
      name: z.string(),
      phone: z.string(),
      vehicleNumber: z.string(),
      vehicleModel: z.string().default(''),
      location: locationSchema.nullable(),
      rating: z.number().nullable(),
    })
    .nullable(),
  /** Prices drivers have asked for during the search. The customer can accept one. */
  bids: z.array(rideBidSchema),
  scheduledFor: z.iso.datetime(),
  cancelledBy: z.string().nullable(),
  cancelReason: z.string(),
  cancelFeePaise: price,
  /** What cancelling costs right now. Null when it is not possible. */
  cancelNowPaise: price.nullable(),
  rating: z.number().int().nullable(),
  /** Chat messages the reader has not opened yet. */
  unread: z.number().int().default(0),
  createdAt: z.iso.datetime(),
})
export type RideDto = z.infer<typeof rideSchema>

export const rideOfferSchema = z.object({
  rideId: z.uuid(),
  service: z.enum(rideServices),
  vehicle: z.string(),
  pickup: placeSchema,
  drop: placeSchema,
  metersToPickup: z.number().int(),
  distanceMeters: z.number().int(),
  totalPaise: price,
  driverPaise: price,
  paymentMethod: z.enum(ridePaymentMethods),
  durationMinutes: z.number().int().default(0),
  stops: z.array(placeSchema).default([]),
  /** Null is a ride for now. */
  scheduledFor: z.iso.datetime().nullable().default(null),
  outstation: rideSchema.shape.outstation.default(null),
  parcel: z.object({ goods: z.string(), weight: z.string(), payer: z.enum(['sender', 'receiver']) }).nullable().default(null),
  /** How much more the driver can ask for. Empty when bidding is off or a price was already asked. */
  bidChoicesPaise: z.array(price),
  /** The price this driver asked for and waits on. */
  askedPaise: price.nullable(),
  expiresAt: z.iso.datetime(),
})
export type RideOfferDto = z.infer<typeof rideOfferSchema>

const code = z.string().regex(/^\d{4}$/, 'Enter the 4-digit code.')
/** What a driver does during a trip. The fare is never sent by the app. */
export const driverStepSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('arriving') }),
  z.object({ to: z.literal('started'), code }),
  z.object({ to: z.literal('arrived') }),
  /** A parcel needs the code of the receiver. */
  z.object({ to: z.literal('completed'), code: code.optional() }),
])
export type DriverStep = z.infer<typeof driverStepSchema>

export const cancelRideSchema = z.object({ reason: text(300).default('') })
export const rateRideSchema = z.object({ rating: z.number().int().min(1).max(5), review: text(500).default('') })
export const listRidesSchema = z.object({
  status: z.enum(rideStates).optional(),
  service: z.enum(rideServices).optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

/** Raising the price during the search. The amount is the whole addition, not one more step. */
export const boostRideSchema = z.object({ boostPaise: price.min(100, 'Add at least Rs 1.') })
export const bidSchema = z.object({ extraPaise: price.min(1) })
export const tipRideSchema = z.object({ tipPaise: price.max(200_000, 'A tip can be up to Rs 2,000.') })
/** Another vehicle for a ride that finds no driver. */
export const switchVehicleSchema = z.object({ vehicleTypeId: z.uuid(), expectedTotalPaise: price })
export const rideAlternativeSchema = z.object({
  vehicleTypeId: z.uuid(),
  name: z.string(),
  totalPaise: price,
  metersAway: z.number().int(),
  etaMinutes: z.number().int().default(1),
  imageUrl: z.string().default(''),
  kind,
})
export type RideAlternativeDto = z.infer<typeof rideAlternativeSchema>

export const nearbySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  vehicleTypeId: z.uuid().optional(),
})
export const vehiclesAtSchema = nearbySchema.pick({ latitude: true, longitude: true }).extend({ service: z.enum(rideServices).default('ride') })
/** A free vehicle on the map. The id stays the same for one day and says nothing about the driver. */
export const nearbyVehicleSchema = locationSchema.extend({ id: z.string().default(''), vehicle: z.string() })
export type NearbyVehicle = z.infer<typeof nearbyVehicleSchema>

/** The road to draw on the map now: to the pickup while the driver comes, otherwise the trip. */
export const rideRouteSchema = z.object({ polyline: z.string(), minutes: z.number().int() })
export type RideRoute = z.infer<typeof rideRouteSchema>

/** A link that shows a ride to anyone who has it. */
export const rideShareSchema = z.object({ url: z.url() })
/** What the page behind that link shows. No surname, no phone number and no codes. */
export const sharedRideSchema = z.object({
  status: z.enum(rideStates),
  isLive: z.boolean(),
  driver: z.string(),
  vehicle: z.string(),
  vehicleNumber: z.string(),
  pickup: z.string(),
  drop: z.string(),
  location: locationSchema.nullable(),
  etaMinutes: z.number().int().nullable(),
})
export type SharedRide = z.infer<typeof sharedRideSchema>

/* ---------- Offers and insurance ---------- */

export const promoInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and digits.'),
    description: text(120).default(''),
    discount: chargeSchema,
    /** 0 is no limit. */
    maxDiscountPaise: price.default(0),
    minFarePaise: price.default(0),
    /** Empty is every zone or vehicle. */
    zoneIds: z.array(z.uuid()).default([]),
    vehicleTypeIds: z.array(z.uuid()).default([]),
    isFirstRideOnly: z.boolean().default(false),
    usageLimit: z.number().int().min(1).nullable().default(null),
    perUserLimit: z.number().int().min(1).nullable().default(null),
    startsAt: z.iso.datetime().nullable().default(null),
    endsAt: z.iso.datetime().nullable().default(null),
    ...activeQuery,
  })
  .refine((promo) => !promo.startsAt || !promo.endsAt || promo.endsAt > promo.startsAt, {
    path: ['endsAt'],
    message: 'The end must be after the start.',
  })
export type PromoInput = z.infer<typeof promoInputSchema>
export type PromoDto = PromoInput & { id: string; usedCount: number }
export const promoSchema = z.object({ ...promoInputSchema.shape, id: z.uuid(), usedCount: z.number().int() })

export const insurancePlanInputSchema = z.object({
  name: text(60).min(2, 'Enter a name.'),
  description: text(300).default(''),
  pricePaise: price.min(1, 'Enter a price.'),
  ...activeQuery,
})
export type InsurancePlanInput = z.infer<typeof insurancePlanInputSchema>
export type InsurancePlanDto = InsurancePlanInput & { id: string }
export const insurancePlanSchema = insurancePlanInputSchema.extend({ id: z.uuid() })

/** For the maps of the admin. Without a key, or when Google refuses it, they show the free map. */
export const adminMapSchema = z.object({ googleKey: z.string().nullable() })

/* ---------- What both apps need to start ---------- */

export const taxiConfigSchema = z.object({
  cancelReasons: z.array(z.string()),
  ticketCategories: z.array(z.string()),
  emergencyNumber: z.string(),
  insurancePlans: z.array(z.object({ id: z.uuid(), name: z.string(), description: z.string(), pricePaise: price })),
  promos: z.array(z.object({ code: z.string(), description: z.string() })),
  quickMessages: z.array(z.string()).default([]),
  services: taxiSettingsSchema.shape.services,
  banners: z.array(taxiBannerSchema).default([]),
})
export type TaxiConfig = z.infer<typeof taxiConfigSchema>

/* ---------- Chat, safety and support ---------- */

export const sendMessageSchema = z.object({
  text: text(500).min(1, 'Write a message.'),
  /** Made by the app, so sending again after a lost answer does not add the message twice. */
  id: z.uuid().optional(),
})
export const messageSchema = z.object({
  id: z.uuid(),
  isMine: z.boolean(),
  sender: z.string(),
  text: z.string(),
  /** The other person has opened the chat since. */
  isSeen: z.boolean().default(false),
  createdAt: z.iso.datetime(),
})
export type MessageDto = z.infer<typeof messageSchema>

export const contactInputSchema = z.object({ name: text(60).min(2, 'Enter a name.'), phone: phoneSchema })
export const contactSchema = z.object({ id: z.uuid(), name: z.string(), phone: z.string() })

export const raiseSosSchema = z.object({
  rideId: z.uuid().nullable().default(null),
  location: locationSchema.nullable().default(null),
})
export const sosStatuses = ['open', 'acknowledged', 'resolved'] as const
export const sosSchema = z.object({
  id: z.uuid(),
  status: z.enum(sosStatuses),
  person: z.object({ name: z.string(), phone: z.string(), role: z.string() }),
  rideId: z.uuid().nullable(),
  location: locationSchema.nullable(),
  contacts: z.array(z.object({ name: z.string(), phone: z.string() })),
  note: z.string(),
  createdAt: z.iso.datetime(),
})
export type SosDto = z.infer<typeof sosSchema>
export const handleSosSchema = z.object({ status: z.enum(['acknowledged', 'resolved']), note: text(500).default('') })

export const ticketStatuses = ['open', 'in_progress', 'closed'] as const
export const openTicketSchema = z.object({
  category: text(80).min(2, 'Choose a topic.'),
  rideId: z.uuid().nullable().default(null),
  text: text(2000).min(5, 'Tell us what happened.'),
})
export const answerTicketSchema = z.object({
  text: text(2000).min(1, 'Write an answer.'),
  /** Only staff can set it. */
  status: z.enum(ticketStatuses).optional(),
})
export const ticketSchema = z.object({
  id: z.uuid(),
  category: z.string(),
  status: z.enum(ticketStatuses),
  rideId: z.uuid().nullable(),
  person: z.object({ name: z.string(), phone: z.string(), role: z.string() }),
  messages: z.array(z.object({ id: z.uuid(), isStaff: z.boolean(), text: z.string(), createdAt: z.iso.datetime() })),
  createdAt: z.iso.datetime(),
})
export type TicketDto = z.infer<typeof ticketSchema>

/* ---------- Invite a friend ---------- */

export const referralSchema = z.object({
  code: z.string(),
  isEnabled: z.boolean(),
  rides: z.number().int(),
  referrerPaise: price,
  invitedPaise: price,
  invited: z.number().int(),
  rewarded: z.number().int(),
  /** False after someone's code was used or the first ride is finished. */
  canUseCode: z.boolean(),
})
export type ReferralDto = z.infer<typeof referralSchema>
export const useReferralSchema = z.object({ code: z.string().trim().toUpperCase().min(4).max(12) })

/* ---------- Self-drive rental ---------- */

export const rentalStates = ['pending', 'confirmed', 'handed_over', 'end_requested', 'completed', 'cancelled'] as const
export type RentalState = (typeof rentalStates)[number]

export const rentalPackageSchema = z.object({
  id: z.uuid(),
  label: text(60).min(1, 'Enter a name.'),
  hours: z.number().int().min(1).max(720),
  pricePaise: price.min(100, 'Enter a price.'),
  /** 0 is no limit. */
  includedKm: z.number().int().min(0).max(20_000).default(0),
  extraHourPaise: price.default(0),
  extraKmPaise: price.default(0),
})
export type RentalPackage = z.infer<typeof rentalPackageSchema>

export const rentalStoreInputSchema = locationSchema.extend({
  name: text(80).min(2, 'Enter a name.'),
  address: text(300).min(5, 'Enter the address.'),
  phone: phoneSchema,
  ...activeQuery,
})
export type RentalStoreInput = z.infer<typeof rentalStoreInputSchema>
export const rentalStoreSchema = rentalStoreInputSchema.extend({ id: z.uuid(), phone: z.string() })
export type RentalStoreDto = z.infer<typeof rentalStoreSchema>

export const rentalVehicleInputSchema = z.object({
  name: text(60).min(2, 'Enter a name.'),
  description: text(500).default(''),
  seats: z.number().int().min(1).max(60),
  imageUrl: imageSchema.default(''),
  storeIds: z.array(z.uuid()).min(1, 'Choose a store.'),
  unitsPerStore: z.number().int().min(1).max(500).default(1),
  packages: z.array(rentalPackageSchema).min(1, 'Add a package.').max(20),
  advanceBps: bps.default(0),
  freeCancelHours: z.number().int().min(0).max(720).default(24),
  cancelFeeBps: bps.default(2_000),
  ...activeQuery,
})
export type RentalVehicleInput = z.infer<typeof rentalVehicleInputSchema>
export const rentalVehicleSchema = rentalVehicleInputSchema.extend({ id: z.uuid() })
export type RentalVehicleDto = z.infer<typeof rentalVehicleSchema>

/** What the customer can choose from. */
export const rentalChoicesSchema = z.object({ stores: z.array(rentalStoreSchema), vehicles: z.array(rentalVehicleSchema) })

export const bookRentalSchema = z.object({
  vehicleId: z.uuid(),
  storeId: z.uuid(),
  packageId: z.uuid(),
  pickupAt: z.iso.datetime(),
  /** Later than the package lasts: the extra hours are added to the price. Null is the end of the package. */
  returnAt: z.iso.datetime().nullable().default(null),
  /** What the customer saw. */
  expectedTotalPaise: price,
})
export type BookRental = z.infer<typeof bookRentalSchema>

export const rentalBillSchema = z.object({
  packagePaise: price,
  extraHours: z.number().int(),
  extraHoursPaise: price,
  drivenKm: z.number().int(),
  extraKm: z.number().int(),
  extraKmPaise: price,
  totalPaise: price,
})
export type RentalBill = z.infer<typeof rentalBillSchema>

export const rentalSchema = z.object({
  id: z.uuid(),
  status: z.enum(rentalStates),
  vehicle: z.string(),
  imageUrl: z.string(),
  store: rentalStoreSchema,
  package: rentalPackageSchema,
  pickupAt: z.iso.datetime(),
  returnAt: z.iso.datetime(),
  advancePaise: price,
  paidPaise: price,
  /** To pay now. 0 when nothing is open. */
  duePaise: price,
  refundPaise: price,
  /** Goes back to the balance when it is cancelled now. Null when cancelling is not possible. */
  cancelRefundPaise: price.nullable(),
  registrationNumber: z.string(),
  meterStart: z.number().int().nullable(),
  meterEnd: z.number().int().nullable(),
  bill: rentalBillSchema.nullable(),
  /** The price before the return, with the extra hours that were booked. */
  estimatePaise: price.default(0),
  /** Where the customer's phone last was while the vehicle is out. Only our team sees it. */
  location: locationSchema.extend({ at: z.iso.datetime() }).nullable().default(null),
  cancelReason: z.string(),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: z.iso.datetime(),
})
export type RentalDto = z.infer<typeof rentalSchema>

const meter = z.number().int().min(0).max(2_000_000)
/** What the team does at the store. */
export const rentalStepSchema = z.discriminatedUnion('to', [
  z.object({ to: z.literal('confirmed') }),
  /** Only after the driving licence was checked. */
  z.object({
    to: z.literal('handed_over'),
    registrationNumber: z.string().trim().toUpperCase().min(4, 'Enter the number plate.').max(15),
    meterStart: meter,
    isLicenceChecked: z.literal(true, 'Check the driving licence first.'),
  }),
  z.object({ to: z.literal('completed'), meterEnd: meter }),
  z.object({ to: z.literal('cancelled'), reason: text(300).min(3, 'Enter a reason.') }),
])
export type RentalStep = z.infer<typeof rentalStepSchema>

export const askQuoteSchema = z.object({
  details: text(1000).min(10, 'Tell us what you need.'),
  pickupAt: z.iso.datetime(),
  returnAt: z.iso.datetime(),
})
export const quoteStatuses = ['pending', 'quoted', 'closed'] as const
export const answerQuoteSchema = z.object({
  status: z.enum(['quoted', 'closed']),
  quotedPaise: price.default(0),
  note: text(500).default(''),
})
export const rentalQuoteSchema = z.object({
  id: z.uuid(),
  details: z.string(),
  pickupAt: z.iso.datetime(),
  returnAt: z.iso.datetime(),
  status: z.enum(quoteStatuses),
  quotedPaise: price,
  note: z.string(),
  customer: z.object({ name: z.string(), phone: z.string() }),
  createdAt: z.iso.datetime(),
})
export type RentalQuoteDto = z.infer<typeof rentalQuoteSchema>

/* ---------- Admin overview and reports ---------- */

/** Days in India, both included. Empty is the last 30 days. */
export const reportRangeSchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
const amounts = {
  rides: z.number().int(),
  completed: z.number().int(),
  cancelled: z.number().int(),
  billedPaise: z.number().int(),
  driverPaise: z.number().int(),
  platformPaise: z.number().int(),
  discountPaise: z.number().int(),
  tipPaise: z.number().int(),
}
export const taxiReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  total: z.object(amounts),
  days: z.array(z.object({ day: z.iso.date(), ...amounts })),
  services: z.array(z.object({ service: z.string(), ...amounts })),
  now: z.object({
    searching: z.number().int(),
    onTrip: z.number().int(),
    scheduled: z.number().int(),
    driversOnline: z.number().int(),
    driversWaiting: z.number().int(),
    openSos: z.number().int(),
    openTickets: z.number().int(),
  }),
})
export type TaxiReport = z.infer<typeof taxiReportSchema>

export const taxiDriverSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  vehicleType: z.string(),
  vehicleNumber: z.string(),
  services: z.array(z.string()),
  isOnline: z.boolean(),
  location: locationSchema.nullable(),
  locatedAt: z.iso.datetime().nullable(),
  rideId: z.uuid().nullable(),
  completed: z.number().int(),
  earnedPaise: z.number().int(),
  rating: z.number().nullable(),
  balancePaise: z.number().int(),
})
export type TaxiDriverDto = z.infer<typeof taxiDriverSchema>

export const passengerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  rides: z.number().int(),
  cancelled: z.number().int(),
  spentPaise: z.number().int(),
  duePaise: z.number().int(),
  balancePaise: z.number().int(),
  lastRideAt: z.iso.datetime(),
})
export type PassengerDto = z.infer<typeof passengerSchema>

export const reviewSchema = z.object({
  rideId: z.uuid(),
  driver: z.string(),
  customer: z.string(),
  rating: z.number().int(),
  review: z.string(),
  createdAt: z.iso.datetime(),
})
export type ReviewDto = z.infer<typeof reviewSchema>
