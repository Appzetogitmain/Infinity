import type { InboundDto, OrderDto, PickListDto, StockState } from '@shared/contracts/warehousing'

/** The rules of the Warehousing screens. Nothing here draws or asks the server, so it can be tested on its own. */

/** One scan. It keeps its number, so the server counts it once however often the phone sends it. */
export type Scan = {
  id: string
  /** The address of the API. */
  path: string
  body: Record<string, unknown>
  /** What it changes, such as a line of a pick list, so the screen can count what is not sent yet. */
  about: string
  quantity: number
  /** For a message when the server refuses it later. */
  label: string
}

/** A number like "3f2a…", made on the phone. It only has to be different each time; it is no secret. */
export const newId = (random: () => number = Math.random) =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => {
    const digit = Math.floor(random() * 16)
    return (letter === 'x' ? digit : (digit % 4) + 8).toString(16)
  })

export type Sent = 'done' | 'later' | { refused: string }
/** Sends the oldest scan first and stops when the connection fails. What the server refuses is not sent again. */
export async function sendAll(queue: readonly Scan[], send: (scan: Scan) => Promise<Sent>, onAnswer: (scan: Scan, refused?: string) => Promise<unknown>) {
  for (const scan of queue) {
    const answer = await send(scan)
    if (answer === 'later') return false
    await onAnswer(scan, answer === 'done' ? undefined : answer.refused)
  }
  return true
}
/** How many of something are scanned and not sent yet. */
export const waitingFor = (queue: readonly Scan[], about: string) => queue.filter((scan) => scan.about === about).reduce((sum, { quantity }) => sum + quantity, 0)

/** What still has no bin: good and damaged goods apart, because they go to different bins. */
export function toPlace({ counted }: InboundDto, queue: readonly Scan[]) {
  return counted.flatMap((line) =>
    ([['good', line.good - line.goodPlaced], ['damaged', line.damaged - line.damagedPlaced]] as [StockState, number][])
      .map(([state, open]) => ({ line, state, left: open - waitingFor(queue, `${line.id}:${state}`) }))
      .filter(({ left }) => left > 0)
  )
}
/** The rest of a walk, in the order of the bins. */
export const toPick = ({ lines }: PickListDto, queue: readonly Scan[]) =>
  lines.map((line) => ({ ...line, left: line.quantity - line.picked - waitingFor(queue, line.allocationId) })).filter(({ left }) => left > 0)

/** Parcels while they are filled: what is in each, by SKU. */
export type Box = { box: string; kg: string; items: Record<string, number> }
export const newBox = (): Box => ({ box: '', kg: '', items: {} })
export const packedOf = (boxes: readonly Box[], sku: string) => boxes.reduce((sum, { items }) => sum + (items[sku] ?? 0), 0)
/** Puts one scanned item into the last parcel, or says why not. */
export function putIn(boxes: readonly Box[], lines: OrderDto['lines'], code: string): { boxes: Box[] } | { problem: string } {
  const wanted = code.trim()
  const line = lines.find(({ sku, barcode }) => sku === wanted.toUpperCase() || (barcode !== '' && barcode === wanted))
  if (!line) return { problem: `${wanted} does not belong to this order.` }
  if (packedOf(boxes, line.sku) >= line.quantity) return { problem: `${line.sku}: all ${line.quantity} are packed already.` }
  return { boxes: boxes.map((one, index) => (index === boxes.length - 1 ? { ...one, items: { ...one.items, [line.sku]: (one.items[line.sku] ?? 0) + 1 } } : one)) }
}
/** Everything is in, and every parcel has a box and a weight. */
export const isPacked = (boxes: readonly Box[], lines: OrderDto['lines']) =>
  lines.every(({ sku, quantity }) => packedOf(boxes, sku) === quantity) && boxes.every(({ box, kg, items }) => box.trim() !== '' && toGrams(kg) > 0 && Object.keys(items).length > 0)

/** "2.5" kg → 2500. 0 when it is no weight. */
export const toGrams = (kg: string) => (/^\d{1,4}([.,]\d{1,3})?$/.test(kg.trim()) ? Math.round(Number(kg.trim().replace(',', '.')) * 1000) : 0)
export const toCount = (text: string) => (/^\d{1,7}$/.test(text.trim()) ? Number(text.trim()) : 0)
/** "31122027" typed as numbers becomes "31-12-2027". */
export const maskDay = (text: string) => {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('-')
}
/** "31-12-2027" → "2027-12-31". Undefined when there is no such day. */
export function toDay(text: string) {
  const [, day, month, year] = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text.trim()) ?? []
  const iso = `${year}-${month}-${day}`
  return year && !Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().slice(0, 10) === iso ? iso : undefined
}
export const showDay = (iso: string) => iso.split('-').reverse().join('-')
