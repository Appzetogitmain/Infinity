import type { BookingState, WalkState } from '@contracts/pet-care'
import type { PackState } from '@contracts/pet-care/packs'
import type { ShopOrderState } from '@contracts/pet-care/shop'
import type { StayState } from '@contracts/pet-care/stays'
import { logger } from '@/config/logger'
import { pushNotice } from '@/core/notifications/push'
import type { Actor } from './pet-care.flow'

/**
 * Messages to the phone of the customer. Call them once the step is saved, and without waiting: one that is not sent changes nothing.
 * Everybody can read a locked phone, so there are no names, addresses, codes, amounts or words about health in them.
 */

/** Title and text. Null: this step needs no message. */
export type Words = readonly [title: string, body: string] | null

/** A newer message about the same thing takes the place of the older one. */
export const tellCustomer = (customerId: string, id: string, title: string, body: string) => void pushNotice([customerId], { key: `pet-care:${id}`, title, body })

/** For a message that first has to look something up. */
export const quietly = (work: () => Promise<unknown>) =>
  void work().catch((error: unknown) => logger.warn({ error: error instanceof Error ? error.message : error }, 'Pet Care: a customer was not told'))

/** "5 Jan, 6:30 pm", in India. */
export const moment = (at: Date) => at.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/* ---------- The steps of an order ---------- */

type Facts = {
  from: string
  /** When it takes place. */
  at?: Date | null
  /** It ends when it is not paid until then. */
  payBy?: Date | null
  isDue?: boolean
  isRefunded?: boolean
}
type Step<S extends string> = Facts & { to: S; actor: Actor }

const see = 'Open the app to see why.'
const refund = ({ isRefunded }: Facts) => (isRefunded ? ' Your refund is in your balance.' : '')
const why = (facts: Facts) => see + refund(facts)
const at = (facts: Facts) => (facts.at ? `${moment(facts.at)}.` : 'Open the app to see it.')
const rest = ({ isDue }: Facts, otherwise: string) => (isDue ? 'Please pay the rest in the app.' : otherwise)
const pay = ({ payBy }: Facts, what = 'pay') => (payBy ? `Please ${what} by ${moment(payBy)} to keep it.` : `Please ${what} in the app to keep it.`)

const bookingWords = (step: Step<BookingState>): Words => {
  switch (step.to) {
    case 'confirmed': return ['Your booking is confirmed', at(step)]
    case 'in_service': return ['Your booking has started', 'We tell you when it is finished.']
    case 'completed': return ['Your booking is finished', rest(step, 'Open the app to see how it went.')]
    case 'declined': return ['Your booking is not possible', why(step)]
    case 'refused': return ['Your booking could not take place', why(step)]
    case 'no_show': return ['You were missed at your booking', why(step)]
    case 'cancelled': return ['Your booking was cancelled', why(step)]
    default: return null
  }
}
const farmWords = (step: Step<BookingState>): Words => {
  switch (step.to) {
    case 'confirmed': return ['Your farm visit is confirmed', at(step)]
    case 'checked_in': return ['The vet has arrived', 'Your farm visit has started.']
    case 'completed': return ['Your farm visit is finished', rest(step, 'Open the app to read the notes.')]
    case 'declined': return ['Your farm visit is not possible', `${why(step)} You can ask another vet.`]
    case 'refused': return ['Your farm visit could not take place', why(step)]
    case 'no_show': return ['You were missed at your farm visit', why(step)]
    case 'cancelled': return ['Your farm visit was cancelled', why(step)]
    default: return null
  }
}
const shootWords = (step: Step<BookingState>): Words => {
  switch (step.to) {
    case 'confirmed': return ['Your photo session is accepted', step.isDue ? pay(step, 'pay the advance') : at(step)]
    case 'checked_in': return ['Your photo session has started', 'We tell you when there are photos to choose from.']
    case 'in_service': return ['Your photos are ready', step.isDue ? 'Please pay the rest in the app to open them.' : 'Open the app to download them.']
    case 'declined': return ['Your photo session is not possible', why(step)]
    case 'refused': return ['Your photo session has ended', why(step)]
    case 'no_show': return ['You were missed at your photo session', why(step)]
    case 'cancelled': return ['Your photo session was cancelled', why(step)]
    // "completed" follows the delivery at once.
    default: return null
  }
}

const onTheWay = (thing: 'walk' | 'trip', who: 'walker' | 'driver') => (step: Step<WalkState>): Words => {
  switch (step.to) {
    case 'assigned': return [`Your ${thing} has a ${who}`, at(step)]
    case 'requested': return [`Your ${who} cannot come`, 'We are asking others for you.']
    case 'in_progress':
      if (step.from === 'incident') return [`Your ${thing} goes on`, 'Follow it in the app.']
      // Our team passes this step only on the way to the end.
      return step.actor === 'admin' ? null : [`Your ${thing} has started`, 'Follow it live in the app.']
    case 'incident': return ['Please open the app now', `There is news about your ${thing}.`]
    case 'returned': return [`Your ${thing} is finished`, rest(step, 'Open the app to see how it went.')]
    case 'unfilled': return [`Nobody was free for your ${thing}`, `Please try another time.${refund(step)}`]
    case 'cancelled': return [`Your ${thing} was cancelled`, why(step)]
    default: return null
  }
}

const stayWords = (step: Step<StayState>): Words => {
  switch (step.to) {
    // From a pack nothing is to pay, and it is confirmed at once.
    case 'accepted': return step.isDue ? ['Your stay is accepted', pay(step)] : null
    case 'confirmed': return ['Your stay is confirmed', 'Open the app to see what to bring.']
    case 'checked_in': return ['Your stay has started', 'You get news in the app every day.']
    case 'emergency': return ['Please open the app now', 'There is urgent news about your stay.']
    case 'in_care': return step.from === 'emergency' ? ['The emergency is over', 'Open the app to read more.'] : null
    case 'ready_for_pickup': return step.actor === 'admin' ? null : ['Your pet can be picked up', rest(step, 'Your code for it is in the app.')]
    case 'completed': return ['Your stay is finished', rest(step, 'Open the app to see how it went.')]
    case 'declined': return ['Your stay is not possible', why(step)]
    case 'cancelled': return ['Your stay was cancelled', why(step)]
    default: return null
  }
}
const sittingWords = (step: Step<StayState>): Words => {
  switch (step.to) {
    case 'accepted': return ['Your sitting is accepted', pay(step)]
    case 'confirmed': return ['Your sitting is confirmed', 'Open the app to see the visits.']
    case 'emergency': return ['Please open the app now', 'There is urgent news about your sitting.']
    case 'in_care': return step.from === 'emergency' ? ['The emergency is over', 'Open the app to read more.'] : null
    case 'ready_for_pickup': return step.actor === 'admin' ? null : ['Your sitting has ended', `${rest(step, 'Please say in the app whether everything is fine.')}${refund(step)}`]
    case 'completed': return ['Your sitting is closed', `Open the app to see how it went.${refund(step)}`]
    case 'declined': return ['Your sitting is not possible', why(step)]
    case 'cancelled': return ['Your sitting was cancelled', why(step)]
    // Each visit has its own message, also the first one.
    default: return null
  }
}

const packWords = (step: Step<PackState>): Words => {
  switch (step.to) {
    case 'active': return ['Your pack is ready', 'You can book with it now.']
    case 'finished': return ['Your pack is used up', 'Open the app to see it.']
    case 'expired': return ['Your pack has ended', 'Its time is over. Open the app to see it.']
    case 'cancelled': return ['Your pack was cancelled', why(step)]
    default: return null
  }
}

const shopWords = (step: Step<ShopOrderState>): Words => {
  switch (step.to) {
    case 'placed': return ['Your order is placed', 'We tell you when it is on its way.']
    case 'packed': return ['Your order is packed', 'It is sent soon.']
    case 'shipped': return ['Your order is on its way', 'Open the app to follow it.']
    case 'delivered': return ['Your order has arrived', 'Tell us in the app if something is wrong.']
    // After a delivery it only means that the days for a return are over.
    case 'completed': return step.from === 'return_requested' ? ['Your return is closed', `Open the app to see the answer.${refund(step)}`] : null
    case 'returned': return step.from === 'return_requested' ? ['Your return is finished', `Open the app to see it.${refund(step)}`] : ['Your order could not be delivered', why(step)]
    case 'rejected': return ['Your order is not possible', why(step)]
    case 'cancelled': return ['Your order was cancelled', why(step)]
    default: return null
  }
}

export const stepWords = {
  booking: bookingWords, farm: farmWords, shoot: shootWords, walk: onTheWay('walk', 'walker'), trip: onTheWay('trip', 'driver'), stay: stayWords, sitting: sittingWords, pack: packWords, shop: shopWords,
}
type Kind = keyof typeof stepWords
type StateOf<K extends Kind> = Parameters<(typeof stepWords)[K]>[0]['to']

/**
 * The message of one change of the status. `saved` is called while it is saved, `send` once that is done.
 * Nobody gets a message about what they did themselves.
 */
export function stepNotice<K extends Kind>(kind: K, { id, to, actor }: { id: string; to: StateOf<K>; actor: Actor }) {
  let known: (Facts & { customerId: string }) | undefined
  return {
    saved: ({ customerId, status }: { customerId: string; status: string }, facts: Omit<Facts, 'from'> = {}) => {
      known = { ...facts, customerId, from: status }
    },
    send: () => {
      if (!known || actor === 'customer') return
      const words = (stepWords[kind] as (step: Step<string>) => Words)({ ...known, to, actor })
      if (words) tellCustomer(known.customerId, id, ...words)
    },
  }
}
