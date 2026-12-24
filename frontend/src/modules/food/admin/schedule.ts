import type { Tone } from '../../../admin/look'

/** A date-and-time box works in the time of this computer; the API takes and gives UTC. */
export const toBox = (iso: string | null) => {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
export const fromBox = (value: string) => (value ? new Date(value).toISOString() : null)

type Timed = { isActive: boolean; startsAt: string | null; endsAt: string | null }

/** What a banner, a coupon or an offer with a start and an end is doing now. */
export function stageOf({ isActive, startsAt, endsAt }: Timed, now = Date.now()): { label: string; tone: Tone } {
  if (endsAt && Date.parse(endsAt) < now) return { label: 'Expired', tone: 'red' }
  if (!isActive) return { label: 'Inactive', tone: 'grey' }
  if (startsAt && Date.parse(startsAt) > now) return { label: 'Scheduled', tone: 'amber' }
  return { label: 'Active', tone: 'green' }
}
