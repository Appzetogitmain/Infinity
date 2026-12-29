import type { HomeServiceState, HsJob, HsJobStep } from '@shared/contracts/home-services'

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

const DAY = 86_400_000
/** "Today, 10:00 am", "Tomorrow, ..." or "Wed 30 Dec, ...". */
export function showWhen(time: string, now: number) {
  const at = new Date(time)
  const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const away = Math.round((dayOf(at) - dayOf(new Date(now))) / DAY)
  const hour = at.getHours()
  const clock = `${hour % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
  const day = away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : at.toDateString().replace(/^(\w+) (\w+) 0?(\d+) .*$/, '$1 $3 $2')
  return `${day}, ${clock}`
}

export const isOpen = (status: HomeServiceState) => status !== 'completed' && !status.startsWith('cancelled')
export const whatIn = (job: Pick<HsJob, 'items'>) =>
  job.items.map((i) => `${[i.name, i.options.join(', ')].filter(Boolean).join(': ')}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join('\n')

/** What the professional does next, and whether the customer has to say a code for it. */
export function nextStep(job: Pick<HsJob, 'status' | 'extrasStatus'>): { to: HsJobStep['to']; label: string; code?: string } | undefined {
  switch (job.status) {
    case 'assigned':
      return { label: 'Start the journey', to: 'on_the_way' }
    case 'on_the_way':
      return { code: 'The customer sees a start code in their app. Ask for it when you arrive.', label: 'I arrived: start the work', to: 'in_progress' }
    case 'in_progress':
      // The customer has to answer first.
      return job.extrasStatus === 'asked' ? undefined : { label: 'Work is done', to: 'work_done' }
    case 'work_done':
      return { code: 'Take the payment first, if any is left. Then ask for the completion code in the customer app.', label: 'Complete the job', to: 'completed' }
    default:
      return undefined
  }
}

export type Typed = { name: string; price: string; quantity: string }
/** The added work as typed, ready to send. Undefined while something is missing. */
export function toExtras(rows: readonly Typed[]) {
  const extras = rows.map(({ name, price, quantity }) => ({ name: name.trim(), pricePaise: Math.round(Number(price) * 100), quantity: Number(quantity) }))
  const isGood = extras.every((e) => e.name.length >= 2 && e.pricePaise >= 100 && Number.isInteger(e.quantity) && e.quantity >= 1 && e.quantity <= 50)
  return extras.length > 0 && isGood ? extras : undefined
}

/** Finished today, and what it earned. */
export function todayOf(jobs: readonly Pick<HsJob, 'status' | 'scheduledAt' | 'earnPaise'>[], now: number) {
  const today = new Date(now).toDateString()
  const mine = jobs.filter((job) => new Date(job.scheduledAt).toDateString() === today)
  const done = mine.filter((job) => job.status === 'completed')
  return { done: done.length, earnedPaise: done.reduce((sum, job) => sum + job.earnPaise, 0), open: mine.filter((job) => isOpen(job.status)).length }
}

const HOUR = 3_600_000
/** Time away from now for some hours, or whole days from midnight to midnight on the clock of the phone. */
export function leaveOf(kind: 'hours' | 'days', startInDays: number, length: number, now: number) {
  if (kind === 'hours') return { startsAt: new Date(now).toISOString(), endsAt: new Date(now + length * HOUR).toISOString() }
  const today = new Date(now)
  const day = (add: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + add)
  // Asked for today, it starts now: the morning is over already.
  const from = startInDays ? day(startInDays) : today
  return { startsAt: from.toISOString(), endsAt: day(startInDays + length).toISOString() }
}
