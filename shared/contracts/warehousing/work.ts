import { z } from 'zod'
import { binCode, countSchema, daySchema, goodsPhoto, phoneSchema, reasonSchema, scanIdSchema, stockStates, text } from './index'

/**
 * The second part of Warehousing (M09): returns, stock counts, transfers and releases, packing jobs, cold rooms and
 * shelves. Temperatures are tenths of a degree Celsius: 45 is 4.5 °C.
 */

const at = z.iso.datetime()
const photosSchema = z.array(goodsPhoto).max(5)
const place = z.object({ id: z.uuid(), name: z.string() })

/* ---------- Returns ---------- */

export const grades = ['sellable', 'repair', 'supplier', 'scrap'] as const
export type Grade = (typeof grades)[number]
export const gradeNames: Record<Grade | 'unknown', string> = { sellable: 'Can be sold', repair: 'Needs repair', supplier: 'Back to the seller', scrap: 'Scrap', unknown: 'Unknown parcel' }
export const decisions = ['repair', 'send_back', 'dispose'] as const
export type Decision = (typeof decisions)[number]
export const decisionNames: Record<Decision, string> = { repair: 'Repair it, then sell it', send_back: 'Send it to me', dispose: 'Dispose of it' }
/** Without an answer of the seller, their own rule is used after this time. */
export const DECISION_DAYS = 7
/** These never go back on sale once they left the building. */
export const isHygienic = ({ goodsType, isHygiene }: { goodsType: string; isHygiene: boolean }) => isHygiene || goodsType === 'food' || goodsType === 'medicine'

export const gradeSchema = z.object({
  scanId: scanIdSchema, allocationId: z.uuid(), quantity: countSchema, grade: z.enum(grades), bin: binCode, note: text(300).default(''), photos: photosSchema.min(1, 'Add a photo of the item.'),
})
export type GradeInput = z.infer<typeof gradeSchema>
export const unknownParcelSchema = z.object({ note: text(300, 5, 'Describe the parcel and its label.'), photos: photosSchema.min(1, 'Add a photo of the parcel.') })
export const closeCaseSchema = z.object({ note: text(300, 3, 'Write what became of it.') })
export const decideSchema = z.object({ decision: z.enum(decisions) })
export const returnRuleSchema = z.object({ rule: z.enum(['send_back', 'dispose']) })
export const returnSchema = z.object({
  id: z.uuid(), code: z.string(), warehouse: place, sellerName: z.string(), externalId: z.string(), sku: z.string(), name: z.string(), batch: z.string(), quantity: z.number(), grade: z.enum([...grades, 'unknown']), note: z.string(), photos: z.array(z.string()), bin: z.string(),
  /** Empty: the seller has not decided. */ decision: z.enum(['', ...decisions]), decideBy: at, mayRepair: z.boolean(), doneAt: at.nullable(), result: z.string(), createdAt: at,
})
export type ReturnDto = z.infer<typeof returnSchema>
export const sellerReturnsSchema = z.object({ rule: z.enum(['send_back', 'dispose']), items: z.array(returnSchema) })

/* ---------- Stock counts ---------- */

export const countStates = ['counting', 'recount', 'review', 'done'] as const
export const countStateNames: Record<(typeof countStates)[number], string> = { counting: 'Being counted', recount: 'Second count', review: 'To approve', done: 'Finished' }
export const countPlanSchema = z.object({ bins: z.array(binCode).min(1, 'Choose at least one bin.').max(100), reason: reasonSchema })
export const countedSchema = z.object({ lineId: z.uuid(), quantity: z.number('Enter a number.').int().min(0).max(1_000_000) })
export const countDecisionSchema = z.object({ isApproved: z.boolean(), reason: reasonSchema })
export const countSheetSchema = z.object({
  id: z.uuid(), code: z.string(), status: z.enum(countStates), reason: z.string(), createdAt: at, closedAt: at.nullable(),
  lines: z.array(z.object({
    id: z.uuid(), bin: z.string(), sellerName: z.string(), sku: z.string(), name: z.string(), batch: z.string(), state: z.enum(stockStates), /** Whether this person has to count it now. */ isOpen: z.boolean(),
    /** Only for a manager, and only when all counts are in. */ result: z.object({ expected: z.number(), counted: z.number(), recounted: z.number().nullable(), isCorrected: z.boolean() }).nullable(),
  })),
})
export type CountSheetDto = z.infer<typeof countSheetSchema>
export const countResultSchema = z.object({ id: z.uuid(), code: z.string(), warehouseName: z.string(), bin: z.string(), sku: z.string(), batch: z.string(), expected: z.number(), counted: z.number(), isCorrected: z.boolean(), note: z.string(), closedAt: at })
export type CountResultDto = z.infer<typeof countResultSchema>

/* ---------- Transfers to another warehouse, and releases to a listed person ---------- */

export const loadStates = ['requested', 'loading', 'in_transit', 'arrived', 'closed', 'cancelled'] as const
export type LoadState = (typeof loadStates)[number]
export const loadStateNames: Record<LoadState, string> = { requested: 'Requested', loading: 'Being loaded', in_transit: 'On the road', arrived: 'Arrived', closed: 'Finished', cancelled: 'Cancelled' }
const wantedLines = z.array(z.object({ productId: z.uuid(), quantity: countSchema })).min(1, 'Add at least one product.').max(100)
/** One or more places. When there is not enough for all, each gets its fair share. */
export const transferInputSchema = z.object({ scanId: scanIdSchema, fromWarehouseId: z.uuid(), note: text(300).default(''), stops: z.array(z.object({ toWarehouseId: z.uuid(), lines: wantedLines })).min(1).max(20) })
  .refine(({ fromWarehouseId, stops }) => stops.every(({ toWarehouseId }) => toWarehouseId !== fromWarehouseId), { path: ['stops'], message: 'Choose another warehouse.' })
export type TransferInput = z.infer<typeof transferInputSchema>
export const releaseInputSchema = z.object({
  scanId: scanIdSchema, warehouseId: z.uuid(), personId: z.uuid(), vehicle: text(40).default(''), note: text(300).default(''), lines: z.array(z.object({ batchId: z.uuid(), quantity: countSchema })).min(1, 'Add at least one lot.').max(100),
})
export type ReleaseInput = z.infer<typeof releaseInputSchema>
export const personInputSchema = z.object({ name: text(80, 2, 'Enter a name.'), phone: phoneSchema })
export const personSchema = personInputSchema.extend({ id: z.uuid() })
export type PersonDto = z.infer<typeof personSchema>
export const startLoadSchema = z.object({
  vehicle: text(40, 3, 'Enter the vehicle number.'), driver: text(80, 2, 'Enter the name of the driver.'), phone: phoneSchema, /** 0: not known. */ maxGrams: z.number().int().min(0).max(100_000_000).default(0),
  isCold: z.boolean().default(false), /** Why another vehicle came than the seller named. */ reason: text(300).default(''),
})
export type StartLoad = z.infer<typeof startLoadSchema>
export const loadScanSchema = z.object({ scanId: scanIdSchema, bin: binCode, /** The barcode or the SKU. */ code: text(64, 1, 'Scan or type the product.'), quantity: countSchema })
export type LoadScan = z.infer<typeof loadScanSchema>
export const leaveSchema = z.object({ seal: text(40, 1, 'Enter the seal number.'), /** What the scale says. 0: not weighed. */ grams: z.number().int().min(0).max(100_000_000).default(0) })
export const arriveSchema = z.object({ seal: text(40, 1, 'Enter the seal number.'), reason: text(300).default('') })
export const unloadSchema = z.object({ scanId: scanIdSchema, lineId: z.uuid(), result: z.enum(['received', 'refused', 'lost']), quantity: countSchema, bin: binCode.optional(), note: text(300).default('') })
  .refine(({ result, bin }) => result !== 'received' || bin, { path: ['bin'], message: 'Scan the bin.' })
  .refine(({ result, note }) => result === 'received' || note.length >= 3, { path: ['note'], message: 'Write the reason.' })
export type Unload = z.infer<typeof unloadSchema>
export const loadReturnSchema = z.object({ scanId: scanIdSchema, lineId: z.uuid(), quantity: countSchema, bin: binCode })
export const loadSchema = z.object({
  id: z.uuid(), code: z.string(), status: z.enum(loadStates), sellerName: z.string(), from: place, /** Null: released to a person. */ to: place.nullable(), person: personInputSchema.nullable(), vehicle: z.string(), driver: z.string(), phone: z.string(), maxGrams: z.number(),
  seal: z.string(), sealNote: z.string(), grams: z.number(), note: z.string(), createdAt: at, leftAt: at.nullable(), closedAt: at.nullable(),
  /** What the seller asked for. */ plan: z.array(z.object({ productId: z.uuid(), sku: z.string(), name: z.string(), batch: z.string(), planned: z.number(), loaded: z.number() })),
  /** What is on the vehicle, each batch apart. */ cargo: z.array(z.object({ id: z.uuid(), sku: z.string(), name: z.string(), batch: z.string(), loaded: z.number(), received: z.number(), refused: z.number(), lost: z.number(), returned: z.number(), note: z.string() })),
})
export type LoadDto = z.infer<typeof loadSchema>

/* ---------- Packing jobs ---------- */

export const jobStates = ['requested', 'sample', 'approved', 'done', 'cancelled'] as const
export type JobState = (typeof jobStates)[number]
export const jobStateNames: Record<JobState, string> = { requested: 'Requested', sample: 'Sample to approve', approved: 'Being packed', done: 'Finished', cancelled: 'Cancelled' }
export const jobInputSchema = z.object({
  scanId: scanIdSchema, warehouseId: z.uuid(), kind: z.enum(['set', 'label']), /** What is made, or what gets the label. */ productId: z.uuid(), quantity: countSchema, instruction: text(1000, 5, 'Say how it is packed.'),
  /** What is in one set. */ parts: z.array(z.object({ productId: z.uuid(), quantity: countSchema.max(1000) })).max(20).default([]),
  batchId: z.uuid().nullable().default(null), labelText: text(500).default(''), /** Printed on the label. It must be the date of the batch. */ labelExpiry: daySchema.nullable().default(null),
}).refine(({ kind, parts }) => kind !== 'set' || parts.length > 0, { path: ['parts'], message: 'Add what is in the set.' })
  .refine(({ productId, parts }) => parts.every((part) => part.productId !== productId), { path: ['parts'], message: 'A set cannot contain itself.' })
  .refine(({ parts }) => new Set(parts.map(({ productId }) => productId)).size === parts.length, { path: ['parts'], message: 'Each product can be there once.' })
  .refine(({ kind, batchId, labelText }) => kind !== 'label' || (batchId && labelText.length >= 3), { path: ['labelText'], message: 'Choose the batch and write the label.' })
export type JobInput = z.infer<typeof jobInputSchema>
export const sampleSchema = z.object({ photo: goodsPhoto, /** For one set or one label. */ pricePaise: z.number().int().min(0).max(10_000_000) })
export const sampleAnswerSchema = z.object({ isApproved: z.boolean(), expectedPricePaise: z.number().int().min(0), note: text(300).default('') })
  .refine(({ isApproved, note }) => isApproved || note.length >= 3, { path: ['note'], message: 'Say what has to change.' })
export const jobWorkSchema = z.object({ scanId: scanIdSchema, made: z.number().int().min(0).max(1_000_000), damaged: z.number().int().min(0).max(1_000_000).default(0), bin: binCode.optional() })
  .refine(({ made, damaged }) => made + damaged > 0, { path: ['made'], message: 'Enter how many are finished.' })
export type JobWork = z.infer<typeof jobWorkSchema>
export const jobSchema = z.object({
  id: z.uuid(), code: z.string(), kind: z.enum(['set', 'label']), status: z.enum(jobStates), warehouse: place, sellerName: z.string(), sku: z.string(), name: z.string(), batch: z.string(), quantity: z.number(), made: z.number(), damaged: z.number(), instruction: z.string(),
  labelText: z.string(), labelExpiry: daySchema.nullable(), samplePhoto: z.string(), pricePaise: z.number(), answerNote: z.string(), parts: z.array(z.object({ sku: z.string(), name: z.string(), quantity: z.number() })), createdAt: at,
})
export type JobDto = z.infer<typeof jobSchema>

/* ---------- Cold rooms ---------- */

export const tenthsSchema = z.number('Enter the temperature.').int().min(-1000).max(1000)
/** A sensor that says nothing for so long is an alarm too. */
export const SILENT_MINUTES = 10
export const readingInputSchema = z.object({ tenths: tenthsSchema })
export const alarmCloseSchema = z.object({ action: text(500, 5, 'Write what you did.'), /** Checked: the goods can be sold again. */ isSafe: z.boolean() })
export const alarmSchema = z.object({
  id: z.uuid(), zoneName: z.string(), warehouseName: z.string(), kind: z.enum(['temperature', 'silent']), tenths: z.number().nullable(), /** Batches that were blocked by it. */ blocked: z.number(), acceptedAt: at.nullable(), action: z.string(), isSafe: z.boolean(), closedAt: at.nullable(), createdAt: at,
})
export type AlarmDto = z.infer<typeof alarmSchema>
export const roomSchema = z.object({
  zoneId: z.uuid(), name: z.string(), warehouseName: z.string(), minTenths: z.number(), maxTenths: z.number(), hasSensor: z.boolean(), last: z.object({ tenths: z.number(), at }).nullable(), readings: z.array(z.object({ tenths: z.number(), at })), alarms: z.array(alarmSchema),
})
export type RoomDto = z.infer<typeof roomSchema>
/** Shown once. Only its fingerprint is saved. */
export const sensorKeySchema = z.object({ key: z.string() })
export const degrees = (tenths: number) => `${(tenths / 10).toFixed(1)} °C`

/* ---------- Shelves near the packing table ---------- */

export const shelfInputSchema = z.object({ bin: binCode, sku: text(40, 1, 'Enter the SKU.').transform((sku) => sku.toUpperCase()), sellerId: z.uuid().optional(), refillAt: countSchema, refillTo: countSchema })
  .refine(({ refillAt, refillTo }) => refillTo > refillAt, { path: ['refillTo'], message: 'Fill it up to more than the limit.' })
export type ShelfInput = z.infer<typeof shelfInputSchema>
export const shelfSchema = z.object({
  id: z.uuid(), bin: z.string(), sku: z.string(), name: z.string(), quantity: z.number(), refillAt: z.number(), refillTo: z.number(),
  /** What to bring now, from the bin with the earliest expiry. Null: full enough, or nothing is in reserve. */ refill: z.object({ stockId: z.uuid(), fromBin: z.string(), quantity: z.number(), isUrgent: z.boolean() }).nullable(),
})
export type ShelfDto = z.infer<typeof shelfSchema>
