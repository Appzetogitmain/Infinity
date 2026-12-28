import { z } from 'zod'
import { addressSchema } from '../addresses'
import { imageSchema } from '../files'
import { paiseSchema } from '../orders'
import type { SettingField } from './features'
import { bookingStates, daySchema, paymentStatuses, petSchema, reviewSchema, species } from './index'
import { walkCodeSchema } from './partner'

/** Contracts for pet photography (M08-F14). Money is whole paise. */

export const photographySettings = z.object({
  /** Paid when the photographer accepts. The rest comes before the files. */
  advanceBps: z.number().int().min(0).max(10_000).default(3_000),
  /** Given back for each day the files are late, and at most in total. */
  lateBps: z.number().int().min(0).max(10_000).default(500),
  maxLateBps: z.number().int().min(0).max(10_000).default(3_000),
  /** Photos are deleted this long after they were delivered. */
  keepDays: z.number().int().min(30).max(3650).default(365),
})
export const photographySettingFields: SettingField<keyof z.infer<typeof photographySettings>>[] = [
  { key: 'advanceBps', label: 'Paid in advance (%)', kind: 'percent' },
  { key: 'lateBps', label: 'Given back for each late day (%)', kind: 'percent' },
  { key: 'maxLateBps', label: 'Given back at most (%)', kind: 'percent' },
  { key: 'keepDays', label: 'Keep the photos (days)', kind: 'count', min: 30, max: 3650 },
]

/* ---------- The rules ---------- */

/** The advance is paid within this time after the photographer accepted, and always before the start. */
export const SHOOT_PAY_HOURS = 24
/** When the pet does not take part and nobody wants a second try, this part of the price goes back, at most what was paid. */
export const NO_PHOTOS_BACK_BPS = 5_000
/** The owner answers the offer of a second try or of money back within this time. */
export const SHOOT_OFFER_HOURS = 24
/** Free changes of the date for rain, by both sides together. */
export const MAX_DATE_CHANGES = 3
/** The owner is reminded louder when no photos were chosen this long after the previews came. */
export const CHOICE_REMIND_DAYS = 14
/** The owner is told this long before the photos are deleted. */
export const DELETE_WARN_DAYS = 14
/** Photos of a session that ended without a delivery are deleted after this. */
export const KEEP_ENDED_DAYS = 30
export const MAX_PREVIEWS = 200
export const PREVIEW_MAX_MB = 5
/** The web server in front of the API takes at most 10 MB in one request. */
export const FINAL_MAX_MB = 9

/** Rounded up to whole rupees, and never more than the price. */
export const advanceOf = (pricePaise: number, advanceBps: number) => Math.min(pricePaise, Math.ceil((pricePaise * advanceBps) / 1_000_000) * 100)
/** A second try is short: half of the time, in steps of half an hour. */
export const repeatMinutesOf = (minutes: number) => Math.min(minutes, Math.max(30, Math.ceil(minutes / 60) * 30))

const text = (max: number) => z.string().trim().max(max)
const paise = z.number().int()
const at = z.iso.datetime()
const count = z.number().int()
const photo = imageSchema.refine((image) => image !== '', 'Choose a photo.')

/* ---------- What a photographer offers ---------- */

/** "studio": the pet comes to the photographer. "home": the photographer comes. "outdoor": both go to the meeting point. */
export const shootPlaces = ['studio', 'home', 'outdoor'] as const
export type ShootPlace = (typeof shootPlaces)[number]
export const shootPlaceNames: Record<ShootPlace, string> = { studio: 'In the studio', home: 'At home', outdoor: 'Outdoors' }
export const shootStyles = ['portrait', 'natural', 'action', 'festive'] as const
export type ShootStyle = (typeof shootStyles)[number]
export const shootStyleNames: Record<ShootStyle, string> = { portrait: 'Portraits', natural: 'Natural moments', action: 'Play and action', festive: 'Dressed up' }

const packageFields = {
  name: text(80).min(2, 'Enter a name.'),
  about: text(500).default(''),
  style: z.enum(shootStyles, 'Choose a style.'),
  place: z.enum(shootPlaces, 'Choose the place.'),
  /** Where both meet outdoors. Empty for the others. */
  meetingPoint: text(200).default(''),
  minutes: count.min(30, 'At least 30 minutes.').max(480, 'At most 8 hours.'),
  maxAnimals: count.min(1, 'At least 1 animal.').max(10, 'At most 10 animals.'),
  /** 0: only the animals are in the photos. */
  maxPeople: count.min(0).max(20, 'At most 20 people.'),
  /** Edited photos that are in the price. */
  photos: count.min(1, 'At least 1 photo.').max(100, 'At most 100 photos.'),
  deliveryDays: count.min(1, 'At least 1 day.').max(60, 'At most 60 days.'),
  pricePaise: paiseSchema.min(100, 'Enter the price.').max(10_000_000, 'This price is too high.'),
  extraPhotoPaise: paiseSchema.min(100, 'Enter the price of one more photo.').max(1_000_000, 'This price is too high.'),
}
export const shootPackageInputSchema = z
  .object({ ...packageFields, isActive: z.boolean().default(true) })
  .refine((v) => (v.place === 'outdoor') === (v.meetingPoint !== ''), { path: ['meetingPoint'], message: 'Write where you meet for a session outdoors.' })
export type ShootPackageInput = z.infer<typeof shootPackageInputSchema>
export const shootPackageSchema = z.object({ ...packageFields, id: z.uuid(), isActive: z.boolean() })
export type ShootPackage = z.infer<typeof shootPackageSchema>

/** Past work that everyone may see. */
export const portfolioInputSchema = z.object({
  photo, place: z.enum(shootPlaces, 'Choose the place.'), style: z.enum(shootStyles, 'Choose a style.'), words: text(120).default(''),
})
export type PortfolioInput = z.infer<typeof portfolioInputSchema>
export const portfolioSchema = z.object({
  id: z.uuid(), photo: z.string(), place: z.enum(shootPlaces), style: z.enum(shootStyles), words: z.string(),
  /** Copied from a session with the permission of the owner. It goes away when the owner takes that back. */
  isFromSession: z.boolean(),
})
export type PortfolioDto = z.infer<typeof portfolioSchema>

/* ---------- Finding a photographer ---------- */

export const findShootsSchema = z.object({
  /** Left out by someone who only looks around. */
  petId: z.uuid().optional(), latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180),
  place: z.enum(shootPlaces).optional(), style: z.enum(shootStyles).optional(),
})
const photographer = z.object({
  id: z.uuid(), name: z.string(), about: z.string(), image: z.string(), area: z.string(), city: z.string(),
  species: z.array(z.enum(species)), homeRadiusKm: z.number(), rating: z.number(), ratingCount: count,
})
export const photographerCardSchema = z.object({
  ...photographer.shape, distanceKm: z.number(),
  /** Some past work that fits the search. */
  photos: z.array(z.string()), fromPaise: paise, packages: count,
})
export type PhotographerCard = z.infer<typeof photographerCardSchema>
/** What counts for a new session, as the admin has set it. */
export const shootTermsSchema = z.object({
  advanceBps: count, lateBps: count, maxLateBps: count, keepDays: count, freeCancelHours: count, bookAheadDays: count,
})
export type ShootTerms = z.infer<typeof shootTermsSchema>
export const photographerPageSchema = z.object({
  photographer, packages: z.array(shootPackageSchema), portfolio: z.array(portfolioSchema), reviews: z.array(reviewSchema), terms: shootTermsSchema,
})
export type PhotographerPage = z.infer<typeof photographerPageSchema>
export const shootSlotsSchema = z.object({ day: daySchema })

/* ---------- Asking for a session ---------- */

export const askShootSchema = z.object({
  packageId: z.uuid(),
  petId: z.uuid(),
  startsAt: at,
  animals: count.min(1, 'At least 1 animal.').max(10),
  people: count.min(0).max(20),
  /** Only for a session at home. */
  address: addressSchema.nullable().default(null),
  /** What frightens the pet, and what helps. */
  scares: text(500).default(''),
  treatsAllowed: z.boolean().default(false),
  /** No flash then. For a nervous animal that is so without asking. */
  isLightSensitive: z.boolean().default(false),
  /** Photos of this session may be shown as past work. Off unless the owner switches it on. */
  allowsMarketing: z.boolean().default(false),
  expectedTotalPaise: paiseSchema,
})
export type AskShoot = z.infer<typeof askShootSchema>

/* ---------- One session ---------- */

/** Where a session stands. "over" ended without photos. */
export const shootStages = ['asked', 'to_pay', 'booked', 'shooting', 'previews', 'choosing', 'editing', 'delivered', 'over'] as const
export type ShootStage = (typeof shootStages)[number]

export const weathers = ['rain', 'storm', 'heat'] as const
export type Weather = (typeof weathers)[number]
export const weatherNames: Record<Weather, string> = { rain: 'Rain', storm: 'Storm', heat: 'Great heat' }
export const moveShootSchema = z.object({ startsAt: at, weather: z.enum(weathers, 'Choose the reason.') })
export type MoveShoot = z.infer<typeof moveShootSchema>

export const startShootSchema = z.object({ code: walkCodeSchema, isRightPet: z.literal(true, 'Check that this is the right pet.') })
export type StartShoot = z.infer<typeof startShootSchema>

/** The pet does not take part. The owner has to agree. */
export const offerShootSchema = z.discriminatedUnion('way', [z.object({ way: z.literal('repeat'), startsAt: at }), z.object({ way: z.literal('refund') })])
export type OfferShoot = z.infer<typeof offerShootSchema>
export const answerOfferSchema = z.object({ agree: z.boolean(), way: z.enum(['repeat', 'refund']) })
export type AnswerOffer = z.infer<typeof answerOfferSchema>

export const marketingSchema = z.object({ isAllowed: z.boolean() })
export const choosePhotosSchema = z.object({
  photoIds: z.array(z.uuid()).min(1, 'Choose your photos.').max(MAX_PREVIEWS).refine((ids) => new Set(ids).size === ids.length, 'Choose each photo once.'),
  /** Wishes for the editing. */
  note: text(500).default(''),
  /** What the app showed for the photos above the package. */
  expectedExtraPaise: paiseSchema,
})
export type ChoosePhotos = z.infer<typeof choosePhotosSchema>
export const publishPhotoSchema = z.object({ words: text(120).default('') })

/** The pictures have no public address. They are read with a login at <session>/photos/<id>/preview and /final. */
export const shootPhotoSchema = z.object({ id: z.uuid(), isChosen: z.boolean(), hasFinal: z.boolean(), isInPortfolio: z.boolean() })
export type ShootPhoto = z.infer<typeof shootPhotoSchema>

const card = {
  id: z.uuid(),
  status: z.enum(bookingStates),
  stage: z.enum(shootStages),
  package: shootPackageSchema.omit({ isActive: true }),
  pet: petSchema.pick({ id: true, name: true, species: true, breed: true, size: true, photo: true, temperament: true, behaviourNote: true }),
  provider: z.object({
    id: z.uuid(), name: z.string(), phone: z.string(), image: z.string(), addressLine: z.string(), area: z.string(), city: z.string(),
    location: z.object({ latitude: z.number(), longitude: z.number() }),
  }),
  customer: z.object({ name: z.string(), phone: z.string() }),
  startsAt: at,
  endsAt: at,
  /** This is the free second try. */
  isRepeat: z.boolean(),
  animals: count,
  people: count,
  /** Where the photographer comes to. The photographer sees only the city until the session is accepted. */
  address: addressSchema.nullable(),
  city: z.string(),
  scares: z.string(),
  treatsAllowed: z.boolean(),
  noFlash: z.boolean(),
  allowsMarketing: z.boolean(),
  replyBy: at.nullable(),
  payBy: at.nullable(),

  /* Money. The total is the price and the extra photos, less what late photos cost the photographer. */
  advancePaise: paise,
  extraPhotos: count,
  extraPaise: paise,
  lateOffPaise: paise,
  totalPaise: paise,
  paidPaise: paise,
  refundPaise: paise,
  /** To pay now. */
  duePaise: paise,
  paymentStatus: z.enum(paymentStatuses),
  canPayOnline: z.boolean(),

  /* The photos. */
  shotAt: at.nullable(),
  previewsAt: at.nullable(),
  chosenAt: at.nullable(),
  /** The last day for the next photos: the previews after the session, or the edited ones after the choice. */
  deliverBy: daySchema.nullable(),
  /** Days after the last day, so far or at the delivery. */
  lateDays: count,
  deliveredAt: at.nullable(),
  /** The last day they can be opened. */
  keepUntil: daySchema.nullable(),
  areFilesDeleted: z.boolean(),
  cancelReason: z.string(),
  createdAt: at,
}
/** A session in a list. */
export const shootCardSchema = z.object(card)
export type ShootCard = z.infer<typeof shootCardSchema>

export const shootSchema = z.object({
  ...card,
  /** The owner reads it to the photographer. Only sent to the owner, once the advance is paid. */
  startCode: z.string().nullable(),
  canCancel: z.boolean(),
  /** What cancelling now gives back, to the customer's balance. */
  cancelRefundPaise: paise,
  /** 0: no more, or not outdoors. */
  changesLeft: count,
  changes: z.array(z.object({ by: z.enum(['customer', 'partner']), weather: z.enum(weathers), from: at, to: at, at })),
  /** Waits for the owner's yes. */
  offer: z.object({ way: z.enum(['repeat', 'refund']), startsAt: at.nullable(), minutes: count, refundPaise: paise, answerBy: at }).nullable(),
  canRepeat: z.boolean(),
  /** What the owner gets when it ends now without photos. */
  noPhotosBackPaise: paise,
  breaks: z.array(z.object({ startedAt: at, endedAt: at.nullable() })),
  /** For the owner only from the moment they are sent. */
  photos: z.array(shootPhotoSchema),
  choiceNote: z.string(),
  canDownload: z.boolean(),
  /** What each late day gives back, and at most. */
  latePaise: paise,
  maxLatePaise: paise,
  review: z.object({ rating: count, comment: z.string() }).nullable(),
})
export type ShootDto = z.infer<typeof shootSchema>

export const listShootsSchema = z.object({ status: z.enum(bookingStates).optional() })
