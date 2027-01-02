/** Prices, distances and times as a driver reads them. */
export const rupees = (paise: number) =>
  `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: paise % 100 ? 2 : 0,
  })}`

/** Whole paise from what was typed, or 0. */
export const toPaise = (text: string) => Math.max(0, Math.round(Number(text) * 100)) || 0

export const distance = (meters: number) =>
  meters < 1000 ? `${Math.round(meters / 10) * 10} m` : `${(meters / 1000).toFixed(1)} km`

const isDoor = /^(flat|house|h\.? ?no|plot|shop|room|floor|door)\b[^a-z]*[a-z]?[^a-z]*$/i

/** The part of an address a driver looks for, and the rest. A house or flat number alone says too little, so it keeps what follows. */
export function placeParts(address: string) {
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean)
  let count = 1
  while (count < parts.length && (parts.slice(0, count).join(', ').length < 6 || isDoor.test(parts[count - 1]!))) count++
  return { name: parts.slice(0, count).join(', '), rest: parts.slice(count).join(', ') }
}

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const days = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')
const DAY = 86_400_000
export const dayStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

export const showTime = (date: Date) =>
  `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${date.getHours() < 12 ? 'am' : 'pm'}`

export function showDate(value: string, now = new Date()) {
  const date = new Date(value)
  const ago = Math.round((dayStart(now) - dayStart(date)) / DAY)
  const day =
    ago === 0
      ? 'Today'
      : ago === 1
        ? 'Yesterday'
        : `${days[date.getDay()]}, ${date.getDate()} ${months[date.getMonth()]}`
  return `${day}, ${showTime(date)}`
}

type Earned = { at: string; paise: number }
/** What was earned and how many trips were finished, today and in the last 7 days. */
export function sumUp(trips: Earned[], now = new Date()) {
  const today = dayStart(now)
  const week = today - 6 * DAY
  const since = (start: number) => {
    const mine = trips.filter(({ at }) => new Date(at).getTime() >= start)
    return { count: mine.length, paise: mine.reduce((sum, trip) => sum + trip.paise, 0) }
  }
  return { today: since(today), week: since(week) }
}
