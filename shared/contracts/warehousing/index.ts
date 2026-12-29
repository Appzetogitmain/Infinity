import { z } from 'zod'

/**
 * Contracts of Warehousing & Fulfilment (M09), Release 1. Money is whole paise, weight is grams, and a day is
 * "2026-12-29" in India. Three things move through statuses: a storage contract, an arrival and an order.
 */

/* ---------- Words ---------- */

export const contractStates = ['enquiry', 'quoted', 'active', 'suspended', 'notice_given', 'ended', 'declined'] as const
export const inboundStates = ['planned', 'arrived', 'checking', 'difference_found', 'put_away', 'closed', 'rejected', 'cancelled'] as const
export const orderStates = ['received', 'on_hold', 'allocated', 'picking', 'packed', 'dispatched', 'delivered', 'returning', 'return_closed', 'cancelled'] as const
export type ContractState = (typeof contractStates)[number]
export type InboundState = (typeof inboundStates)[number]
export type OrderState = (typeof orderStates)[number]

export const stateNames: Record<ContractState | InboundState | OrderState, string> = {
  enquiry: 'Enquiry', quoted: 'Quoted', active: 'Active', suspended: 'Suspended', notice_given: 'Notice given', ended: 'Ended', declined: 'Declined',
  planned: 'Planned', arrived: 'Arrived', checking: 'Being checked', difference_found: 'Difference found', put_away: 'Being put away', closed: 'Closed', rejected: 'Refused',
  cancelled: 'Cancelled', received: 'Received', on_hold: 'On hold', allocated: 'Stock reserved', picking: 'Being picked', packed: 'Packed', dispatched: 'Dispatched',
  delivered: 'Delivered', returning: 'Coming back', return_closed: 'Return closed',
}

/** "dangerous" can be named in an enquiry, so it is refused with a clear answer. No zone may allow it. */
export const goodsTypes = ['general', 'food', 'electronics', 'clothing', 'fragile', 'liquids', 'medicine', 'dangerous'] as const
export type GoodsType = (typeof goodsTypes)[number]
export const goodsNames: Record<GoodsType, string> = {
  general: 'General goods', food: 'Packed food', electronics: 'Electronics', clothing: 'Clothing', fragile: 'Fragile goods', liquids: 'Liquids', medicine: 'Medicine',
  dangerous: 'Dangerous goods',
}
export const storableGoods = goodsTypes.filter((type): type is Exclude<GoodsType, 'dangerous'> => type !== 'dangerous')

export const roles = ['owner', 'manager', 'picker', 'dispatch'] as const
export type Role = (typeof roles)[number]
export const roleNames: Record<Role, string> = { owner: 'Owner', manager: 'Warehouse manager', picker: 'Picker or packer', dispatch: 'Dispatch' }
const permissions = {
  /** Change the warehouse itself. A warehouse of Infinity has no owner, so its managers do it. */
  own: ['owner', 'manager'],
  /** Zones, staff, quotes, contracts, corrections of stock. */
  manage: ['owner', 'manager'],
  /** Receive, put away, move, pick and pack. */
  floor: ['owner', 'manager', 'picker'],
  /** Hand parcels over and record what became of them. */
  dispatch: ['owner', 'manager', 'dispatch'],
  view: roles,
} as const satisfies Record<string, readonly Role[]>
export type Permission = keyof typeof permissions
export const can = (role: Role, permission: Permission) => (permissions[permission] as readonly Role[]).includes(role)

export const movementReasons = ['received', 'moved', 'picked', 'put_back', 'damaged', 'corrected', 'loaded', 'unloaded', 'packed', 'made', 'repaired', 'sent_back', 'disposed'] as const
export const reasonNames: Record<(typeof movementReasons)[number], string> = {
  received: 'Received', moved: 'Moved', picked: 'Picked', put_back: 'Put back', damaged: 'Marked damaged', corrected: 'Corrected',
  loaded: 'Loaded on a vehicle', unloaded: 'Received from a warehouse', packed: 'Packed into a set', made: 'Made as a set', repaired: 'Repaired', sent_back: 'Sent back to the seller', disposed: 'Disposed of',
}
export const stockStates = ['good', 'damaged'] as const
export type StockState = (typeof stockStates)[number]

/* ---------- Pieces ---------- */

export const text = (max: number, min = 0, problem = 'This is too short.') => z.string().trim().min(min, problem).max(max)
export const daySchema = z.iso.date('Enter a day.')
export const phoneSchema = z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.')
const pincodeSchema = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code.')
const paiseSchema = z.number('Enter an amount.').int().min(0, 'The amount cannot be below zero.').max(1_000_000_000)
export const countSchema = z.number('Enter a number.').int('Enter a whole number.').min(1, 'Enter at least 1.').max(1_000_000)
export const codeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/, 'Use letters, numbers, dots and dashes only.')
/** Made by the phone for each scan. A scan that is sent twice counts once. */
export const scanIdSchema = z.uuid()
export const reasonSchema = text(300, 3, 'Enter a reason.')
export const binCode = codeSchema
/** The path of a photo that this module saved. */
export const goodsPhoto = z.string().startsWith('/files/public/warehousing/')
export const giveReasonSchema = z.object({ reason: reasonSchema })
const at = z.iso.datetime()
const eventSchema = z.object({ status: z.string(), at, reason: z.string() })

const placeInput = {
  addressLine: text(200, 5, 'Enter the address.'), city: text(80, 2, 'Enter the city.'), state: text(80, 2, 'Enter the state.'), pincode: pincodeSchema,
}

/* ---------- Seller ---------- */

export const sellerInputSchema = z.object({
  businessName: text(120, 2, 'Enter the name of the business.'), contactName: text(80, 2, 'Enter your name.'), phone: phoneSchema,
  email: z.union([z.literal(''), z.email('Enter a valid email address.')]).default(''),
  gstin: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Enter a valid GST number.')]).default(''),
  ...placeInput,
})
export type SellerInput = z.infer<typeof sellerInputSchema>
export const sellerSchema = sellerInputSchema.extend({ id: z.uuid() })
export type SellerDto = z.infer<typeof sellerSchema>

/* ---------- Warehouse, staff, zones and bins ---------- */

export const warehouseInputSchema = z.object({
  name: text(120, 2, 'Enter the name of the warehouse.'), contactName: text(80, 2, 'Enter the contact person.'), phone: phoneSchema, about: text(1000).default(''), ...placeInput,
})
export type WarehouseInput = z.infer<typeof warehouseInputSchema>
export const approvalStates = ['pending', 'approved', 'rejected'] as const
export const warehouseSchema = warehouseInputSchema.extend({
  id: z.uuid(), role: z.enum(roles), /** Run by Infinity itself, not by a partner. */ isOurs: z.boolean(),
  approvalStatus: z.enum(approvalStates), rejectionReason: z.string(), isActive: z.boolean(), createdAt: at,
})
export type WarehouseDto = z.infer<typeof warehouseSchema>
export const adminWarehouseSchema = warehouseSchema.omit({ role: true }).extend({ units: z.number(), unitsReserved: z.number(), contracts: z.number() })
export type AdminWarehouseDto = z.infer<typeof adminWarehouseSchema>
/** A warehouse of Infinity starts with one manager, who logs in with this phone. */
export const ownWarehouseInputSchema = warehouseInputSchema.extend({ managerName: text(80, 2, 'Enter the name of the manager.'), managerPhone: phoneSchema })
export type OwnWarehouseInput = z.infer<typeof ownWarehouseInputSchema>
export const approvalSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }), z.object({ decision: z.literal('reject'), reason: reasonSchema }),
])
export const activeSchema = z.object({ isActive: z.boolean() })

export const staffInputSchema = z.object({ phone: phoneSchema, name: text(80, 2, 'Enter a name.'), role: z.enum(['manager', 'picker', 'dispatch']) })
export type StaffInput = z.infer<typeof staffInputSchema>
export const staffSchema = staffInputSchema.extend({ id: z.uuid(), status: z.enum(['invited', 'active']) })
export type StaffDto = z.infer<typeof staffSchema>
export const inviteSchema = z.object({ id: z.uuid(), role: z.enum(roles), warehouseName: z.string() })

export const zoneKinds = ['storage', 'space', 'rack'] as const
export type ZoneKind = (typeof zoneKinds)[number]
export const zoneKindNames: Record<ZoneKind, string> = { storage: 'Storage with our team', space: 'Space to rent', rack: 'Rack to rent' }
export const zoneInputSchema = z.object({
  code: codeSchema, name: text(80, 2, 'Enter a name.'),
  /** How many pallet places it has. This is what is rented out. */
  units: countSchema, goods: z.array(z.enum(storableGoods)).min(1, 'Choose the goods this zone accepts.'),
  /** For one pallet place and one day, shown to sellers. A quote can differ. */
  ratePaise: paiseSchema, isActive: z.boolean().default(true),
  /** "storage" with the work of the warehouse. "space" and "rack" are rented without it. */ kind: z.enum(zoneKinds).default('storage'),
  /** A cold room keeps this range, in tenths of a degree. Empty: not controlled. */ minTenths: z.number().int().min(-1000).max(1000).nullable().default(null), maxTenths: z.number().int().min(-1000).max(1000).nullable().default(null),
  areaSqft: z.number().int().min(0).max(10_000_000).default(0), heightFt: z.number().int().min(0).max(500).default(0), docks: z.number().int().min(0).max(500).default(0), photos: z.array(goodsPhoto).max(8).default([]),
  rules: text(1000).default(''), accessHours: text(120).default(''),
}).refine(({ minTenths, maxTenths }) => (minTenths === null) === (maxTenths === null) && (minTenths ?? 0) <= (maxTenths ?? 0), { path: ['maxTenths'], message: 'Enter both temperatures, the lower one first.' })
export type ZoneInput = z.infer<typeof zoneInputSchema>
export const zoneSchema = zoneInputSchema.safeExtend({ id: z.uuid(), unitsFree: z.number(), bins: z.number(), hasSensor: z.boolean() })
export type ZoneDto = z.infer<typeof zoneSchema>

/** Makes the bins of some racks at once: rack A, 3 levels, 5 places → A-01-1 … A-03-5. */
export const binsInputSchema = z.object({
  zoneId: z.uuid(), rack: codeSchema.max(10, 'Use at most 10 letters.'), levels: z.number().int().min(1).max(20), places: z.number().int().min(1).max(50), /** 0: no limit. */ maxGrams: z.number().int().min(0).max(100_000_000),
})
export type BinsInput = z.infer<typeof binsInputSchema>
export const binSchema = z.object({
  id: z.uuid(), code: z.string(), zoneId: z.uuid(), zoneCode: z.string(), maxGrams: z.number(), isActive: z.boolean(), items: z.number(), grams: z.number(),
})
export type BinDto = z.infer<typeof binSchema>

/* ---------- Storage contract ---------- */

const spaceShape = {
  kind: z.enum(zoneKinds), minTenths: z.number().nullable(), maxTenths: z.number().nullable(), areaSqft: z.number(), heightFt: z.number(), docks: z.number(), photos: z.array(z.string()), rules: z.string(), accessHours: z.string(),
}
export const spaceSchema = z.object({
  warehouse: z.object({ id: z.uuid(), name: z.string(), about: z.string(), addressLine: z.string(), city: z.string(), state: z.string(), pincode: z.string(), isOurs: z.boolean() }),
  zones: z.array(z.object({ id: z.uuid(), name: z.string(), unitsFree: z.number(), goods: z.array(z.enum(goodsTypes)), ratePaise: z.number(), ...spaceShape })),
})
export type SpaceDto = z.infer<typeof spaceSchema>

export const enquiryInputSchema = z.object({
  zoneId: z.uuid(), goodsType: z.enum(goodsTypes), goods: text(500, 3, 'Say what you want to store.'), units: countSchema, startDay: daySchema,
  /** Empty: until one side gives notice. */
  endDay: daySchema.nullable().default(null),
}).refine(({ startDay, endDay }) => !endDay || endDay > startDay, { path: ['endDay'], message: 'The end must be after the start.' })
export type EnquiryInput = z.infer<typeof enquiryInputSchema>

const ratesShape = {
  /** For one pallet place and one day. */
  storagePaise: paiseSchema, /** For each unit received and put away. */ handlingPaise: paiseSchema, /** For each order, with one item. */ orderPaise: paiseSchema,
  /** For each item after the first. */ itemPaise: paiseSchema,
}
export const QUOTE_DAYS = 7
export const quoteInputSchema = z.object({ ...ratesShape, depositPaise: paiseSchema, noticeDays: z.number().int().min(0).max(365), terms: text(4000, 10, 'Write the terms, with insurance and liability.') })
export type QuoteInput = z.infer<typeof quoteInputSchema>
/** The deposit the seller saw, so nobody agrees to another amount. */
export const acceptQuoteSchema = z.object({ expectedDepositPaise: paiseSchema })
export const endContractSchema = z.object({ duesPaise: paiseSchema, note: text(300).default('') })
  .refine(({ duesPaise, note }) => !duesPaise || note.length >= 3, { path: ['note'], message: 'Say what is kept from the deposit.' })
export type EndContract = z.infer<typeof endContractSchema>

/** Rented without work: a visit first, people with access, and a report at the start and the end. */
export const visitSchema = z.object({ at })
export const accessSchema = z.object({ people: z.array(z.object({ name: text(80, 2, 'Enter a name.'), phone: phoneSchema })).max(50) })
export const conditions = ['good', 'worn', 'damaged', 'missing'] as const
export const conditionNames: Record<(typeof conditions)[number], string> = { good: 'Good', worn: 'Worn', damaged: 'Damaged', missing: 'Missing' }
const reportSchema = z.array(z.object({ item: text(80, 2, 'Name the item.'), condition: z.enum(conditions), note: text(300).default('') })).min(1, 'Add at least one item.').max(100)
export const reportInputSchema = z.object({ when: z.enum(['entry', 'exit']), items: reportSchema })
export type ReportInput = z.infer<typeof reportInputSchema>
export const moreUnitsSchema = z.object({ units: countSchema })
export const contractSchema = z.object({
  kind: z.enum(zoneKinds), visitAt: at.nullable(), /** The warehouse has agreed to the time. */ isVisitSet: z.boolean(), /** Empty after the last day. */ people: accessSchema.shape.people, entryReport: reportSchema.nullable(), exitReport: reportSchema.nullable(),
  id: z.uuid(), status: z.enum(contractStates), warehouse: z.object({ id: z.uuid(), name: z.string(), city: z.string(), phone: z.string() }), zoneName: z.string(),
  seller: z.object({ id: z.uuid(), businessName: z.string(), contactName: z.string(), phone: z.string() }),
  goodsType: z.enum(goodsTypes), goods: z.string(), units: z.number(), startDay: daySchema, endDay: daySchema.nullable(), ...ratesShape,
  depositPaise: z.number(), paidPaise: z.number(), noticeDays: z.number(), terms: z.string(), quoteUntil: at.nullable(), isAccepted: z.boolean(),
  /** What the seller has to pay now: the deposit to start, later the open invoices. */ duePaise: z.number(), noticeEndsOn: daySchema.nullable(), duesPaise: z.number(), duesNote: z.string(), returnedPaise: z.number(),
  createdAt: at, history: z.array(eventSchema),
})
export type ContractDto = z.infer<typeof contractSchema>
export const usageSchema = z.array(z.object({ day: daySchema, units: z.number(), binsUsed: z.number(), items: z.number() }))

/** What the seller owes for a month. There is no tax on it yet: finance has to say how. */
export const invoiceSchema = z.object({
  id: z.uuid(), code: z.string(), contractId: z.uuid(), warehouseName: z.string(), sellerName: z.string(), firstDay: daySchema, lastDay: daySchema,
  placeDays: z.number(), unitsReceived: z.number(), orders: z.number(), extraItems: z.number(),
  storagePaise: z.number(), handlingPaise: z.number(), ordersPaise: z.number(), itemsPaise: z.number(), packedUnits: z.number(), packingPaise: z.number(), totalPaise: z.number(), paidAt: at.nullable(), createdAt: at,
})
export type InvoiceDto = z.infer<typeof invoiceSchema>
/** The events behind the numbers of an invoice. */
export const invoiceDetailSchema = invoiceSchema.extend({
  days: z.array(z.object({ day: daySchema, units: z.number() })), arrivals: z.array(z.object({ code: z.string(), units: z.number() })), sent: z.array(z.object({ externalId: z.string(), items: z.number() })),
  packed: z.array(z.object({ code: z.string(), units: z.number(), paise: z.number() })),
})
export type InvoiceDetailDto = z.infer<typeof invoiceDetailSchema>

/* ---------- Products and stock ---------- */

export const productInputSchema = z.object({
  sku: codeSchema, name: text(160, 2, 'Enter the name of the product.'), /** What the scanner reads. Empty: the SKU. */ barcode: z.string().trim().max(64).default(''),
  goodsType: z.enum(storableGoods), hasExpiry: z.boolean().default(false), /** 0: not known. */ unitGrams: z.number().int().min(0).max(5_000_000), lowStockAt: z.number().int().min(0).max(1_000_000).default(0),
  isActive: z.boolean().default(true), /** A return never goes back on sale. */ isHygiene: z.boolean().default(false), /** Not offered to other shops, so two of them never sell the last one. */ safetyStock: z.number().int().min(0).max(1_000_000).default(0),
  /** The warmest it may get, in tenths of a degree. Then only a cold room takes it. */ maxTenths: z.number().int().min(-1000).max(1000).nullable().default(null),
})
export type ProductInput = z.infer<typeof productInputSchema>
export const productSchema = productInputSchema.extend({
  id: z.uuid(), onHand: z.number(), reserved: z.number(), /** Damaged, in a blocked batch or expired. */ blocked: z.number(), /** On hand, less reserved, less blocked. */ available: z.number(), isLow: z.boolean(), /** On a vehicle between two warehouses. */ inTransit: z.number(), /** Available less the safety stock. */ forChannels: z.number(),
})
export type ProductDto = z.infer<typeof productSchema>

export const stockSchema = z.object({
  id: z.uuid(), sellerName: z.string(), productId: z.uuid(), sku: z.string(), name: z.string(), barcode: z.string(), batchId: z.uuid(), batch: z.string(), expiresOn: daySchema.nullable(), isBlocked: z.boolean(),
  warehouseName: z.string(), binId: z.uuid(), bin: z.string(), state: z.enum(stockStates), quantity: z.number(), reserved: z.number(),
})
export type StockDto = z.infer<typeof stockSchema>
export const movementSchema = z.object({
  id: z.uuid(), sku: z.string(), batch: z.string(), state: z.enum(stockStates), from: z.string(), to: z.string(), quantity: z.number(), reason: z.enum(movementReasons), note: z.string(), person: z.string(), at,
})
export type MovementDto = z.infer<typeof movementSchema>

export const moveStockSchema = z.object({ scanId: scanIdSchema, stockId: z.uuid(), toBin: codeSchema, quantity: countSchema })
export const damageStockSchema = z.object({ scanId: scanIdSchema, stockId: z.uuid(), quantity: countSchema, reason: reasonSchema })
/** `quantity` is what was really counted in the bin. */
export const correctStockSchema = z.object({ scanId: scanIdSchema, stockId: z.uuid(), quantity: z.number().int().min(0).max(1_000_000), reason: reasonSchema })
export const blockBatchSchema = z.object({ isBlocked: z.boolean(), reason: reasonSchema })
export const countTaskSchema = z.object({ id: z.uuid(), bin: z.string(), sku: z.string(), reason: z.string(), createdAt: at })
export type CountTaskDto = z.infer<typeof countTaskSchema>

/* ---------- Arrivals ---------- */

export const inboundInputSchema = z.object({
  contractId: z.uuid(), expectedAt: at, vehicle: text(40).default(''), note: text(500).default(''),
  lines: z.array(z.object({ productId: z.uuid(), quantity: countSchema })).min(1, 'Add at least one product.').max(200),
}).refine(({ lines }) => new Set(lines.map(({ productId }) => productId)).size === lines.length, { path: ['lines'], message: 'Each product can be there once.' })
export type InboundInput = z.infer<typeof inboundInputSchema>
export const countLineSchema = z.object({
  scanId: scanIdSchema, /** The barcode or the SKU. */ code: text(64, 1, 'Scan or type the product.'), batch: z.string().trim().toUpperCase().max(40).default(''), expiresOn: daySchema.nullable().default(null),
  good: z.number().int().min(0).max(1_000_000), damaged: z.number().int().min(0).max(1_000_000), photos: z.array(goodsPhoto).max(5).default([]),
  /** What the thermometer says. Needed for goods that must stay cold. */ tenths: z.number().int().min(-1000).max(1000).nullable().default(null),
}).refine(({ good, damaged }) => good + damaged > 0, { path: ['good'], message: 'Enter how many you counted.' })
  .refine(({ damaged, photos }) => !damaged || photos.length > 0, { path: ['photos'], message: 'Add a photo of the damage.' })
export type CountLine = z.infer<typeof countLineSchema>
export const putAwaySchema = z.object({ scanId: scanIdSchema, lineId: z.uuid(), bin: codeSchema, quantity: countSchema, state: z.enum(stockStates) })
export type PutAway = z.infer<typeof putAwaySchema>
export const answerDifferenceSchema = z.object({ answer: z.enum(['accept', 'recount']), note: text(300).default('') })
/** The manager may go on alone when the seller has not answered for this long. */
export const ANSWER_HOURS = 24

export const inboundSchema = z.object({
  id: z.uuid(), code: z.string(), status: z.enum(inboundStates), contractId: z.uuid(), warehouse: z.object({ id: z.uuid(), name: z.string() }), sellerName: z.string(), expectedAt: at, arrivedAt: at.nullable(), checkedAt: at.nullable(),
  vehicle: z.string(), note: z.string(), answerNote: z.string(),
  products: z.array(z.object({ productId: z.uuid(), sku: z.string(), name: z.string(), planned: z.number(), good: z.number(), damaged: z.number(), /** Counted less planned. */ difference: z.number() })),
  counted: z.array(z.object({
    id: z.uuid(), sku: z.string(), name: z.string(), batch: z.string(), expiresOn: daySchema.nullable(), good: z.number(), damaged: z.number(), goodPlaced: z.number(), damagedPlaced: z.number(), photos: z.array(z.string()),
    suggestedBins: z.array(z.string()),
  })),
  createdAt: at, history: z.array(eventSchema),
})
export type InboundDto = z.infer<typeof inboundSchema>

/* ---------- Orders ---------- */

const shipShape = { name: text(80, 2, 'Enter the name of the receiver.'), phone: phoneSchema, address: text(300, 5, 'Enter the address.'), city: text(80, 2, 'Enter the city.'), state: text(80, 2, 'Enter the state.'), pincode: pincodeSchema }
export const shipToSchema = z.object(shipShape)
export type ShipTo = z.infer<typeof shipToSchema>
export const orderInputSchema = z.object({
  channel: text(40, 1).default('Manual'), /** The seller's own order number. It is unique for each seller and channel. */ externalId: text(50, 1, 'Enter the order number.'),
  shipTo: shipToSchema, isUrgent: z.boolean().default(false), /** Several warehouses may send their parts. */ canSplit: z.boolean().default(false), note: text(300).default(''),
  lines: z.array(z.object({ sku: codeSchema, quantity: countSchema.max(10_000) })).min(1, 'Add at least one product.').max(50),
}).refine(({ lines }) => new Set(lines.map(({ sku }) => sku)).size === lines.length, { path: ['lines'], message: 'Each product can be there once.' })
export type OrderInput = z.infer<typeof orderInputSchema>

export const IMPORT_ROWS = 300
export const importColumns = ['order_id', 'sku', 'quantity', 'name', 'phone', 'address', 'city', 'state', 'pincode'] as const
export const importInputSchema = z.object({ channel: text(40, 1, 'Enter where the orders come from.'), csv: z.string().min(1, 'The file is empty.').max(90_000, 'This file is too large. Send it in parts.') })
export const importResultSchema = z.object({ created: z.number(), repeated: z.number(), errors: z.array(z.object({ row: z.number(), orderId: z.string(), problem: z.string() })) })
export type ImportResult = z.infer<typeof importResultSchema>

export const parcelSchema = z.object({ id: z.uuid(), code: z.string(), box: z.string(), grams: z.number(), items: z.array(z.object({ sku: z.string(), quantity: z.number() })), dispatchId: z.uuid().nullable() })
export type ParcelDto = z.infer<typeof parcelSchema>
export const orderSchema = z.object({
  id: z.uuid(), status: z.enum(orderStates), channel: z.string(), externalId: z.string(), sellerName: z.string(), warehouse: z.object({ id: z.uuid(), name: z.string() }).nullable(), shipTo: shipToSchema, isUrgent: z.boolean(), canSplit: z.boolean(), /** The order this part was taken from. */ splitFrom: z.string(), note: z.string(),
  /** Why it waits, and who has to act. */ holdReason: z.string(), heldFor: z.enum(['', 'seller', 'warehouse']),
  lines: z.array(z.object({ id: z.uuid(), sku: z.string(), barcode: z.string(), name: z.string(), quantity: z.number(), picked: z.number() })),
  /** Items that were taken out and must go back into bins. */ toPutBack: z.array(z.object({ allocationId: z.uuid(), sku: z.string(), name: z.string(), batch: z.string(), bin: z.string(), quantity: z.number() })),
  parcels: z.array(parcelSchema), carrier: z.string(), proof: z.string(), createdAt: at, history: z.array(eventSchema),
})
export type OrderDto = z.infer<typeof orderSchema>
export const putBackSchema = z.object({ scanId: scanIdSchema, allocationId: z.uuid(), bin: codeSchema, quantity: countSchema, state: z.enum(stockStates) })

/* ---------- Pick, pack and dispatch ---------- */

export const pickListInputSchema = z.object({ orderIds: z.array(z.uuid()).min(1, 'Choose at least one order.').max(20, 'Choose at most 20 orders.') })
export const pickScanSchema = z.object({ scanId: scanIdSchema, allocationId: z.uuid(), bin: codeSchema, /** The barcode or the SKU. */ code: text(64, 1, 'Scan or type the product.'), quantity: countSchema })
export type PickScan = z.infer<typeof pickScanSchema>
export const shortPickSchema = z.object({ scanId: scanIdSchema, allocationId: z.uuid() })
export const pickListSchema = z.object({
  id: z.uuid(), code: z.string(), picker: z.string(), createdAt: at,
  orders: z.array(z.object({ id: z.uuid(), externalId: z.string(), isUrgent: z.boolean(), isPicked: z.boolean() })),
  /** In the order of the bins, so the picker walks once. */
  lines: z.array(z.object({ allocationId: z.uuid(), orderId: z.uuid(), externalId: z.string(), bin: z.string(), sku: z.string(), name: z.string(), batch: z.string(), quantity: z.number(), picked: z.number() })),
})
export type PickListDto = z.infer<typeof pickListSchema>

/** How far the weight on the scale may be from the sum of the products before someone has to check it. */
export const WEIGHT_TOLERANCE = 0.2
export const packInputSchema = z.object({
  parcels: z.array(z.object({ box: text(40, 1, 'Enter the box.'), grams: countSchema.max(1_000_000), items: z.array(z.object({ code: text(64, 1), quantity: countSchema })).min(1) })).min(1).max(20),
  isWeightChecked: z.boolean().default(false),
})
export type PackInput = z.infer<typeof packInputSchema>

export const dispatchInputSchema = z.object({ carrier: text(80, 2, 'Enter the carrier or driver.'), vehicle: text(40).default('') })
export const dispatchScanSchema = z.object({ code: text(40, 1, 'Scan or type the parcel.') })
export const handOverSchema = z.object({ /** How many parcels the carrier counted. */ parcels: z.number().int().min(1), handedTo: text(80, 2, 'Enter who took the parcels.'), seal: text(40).default('') })
export type HandOver = z.infer<typeof handOverSchema>
export const dispatchSchema = z.object({
  id: z.uuid(), code: z.string(), carrier: z.string(), vehicle: z.string(), seal: z.string(), handedTo: z.string(), handedAt: at.nullable(), createdAt: at,
  parcels: z.array(z.object({ id: z.uuid(), code: z.string(), externalId: z.string(), city: z.string(), grams: z.number() })),
})
export type DispatchDto = z.infer<typeof dispatchSchema>
export const outcomeSchema = z.object({ outcome: z.enum(['delivered', 'returning']), note: text(300, 3, 'Write who received it, or why it comes back.') })

/* ---------- The start screen ---------- */

/** Who this login is here: a seller, someone at a warehouse, or both. */
export const meSchema = z.object({ seller: sellerSchema.nullable(), warehouses: z.array(warehouseSchema), invites: z.array(inviteSchema) })
export type MeDto = z.infer<typeof meSchema>
export const boardSchema = z.object({
  enquiries: z.number(), arrivals: z.number(), toPutAway: z.number(), onHold: z.number(), toPick: z.number(), toPack: z.number(), toDispatch: z.number(), toCount: z.number(), toPutBack: z.number(),
  returns: z.number(), counts: z.number(), loads: z.number(), jobs: z.number(), alarms: z.number(), refills: z.number(),
})
export type BoardDto = z.infer<typeof boardSchema>
