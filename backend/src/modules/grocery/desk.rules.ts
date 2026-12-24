/** Small rules behind the admin desk. Nothing here reads the database, so it is tested without one. */

/** A date as "2026-12" in India. */
const monthInIndia = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Kolkata' }).format(date).slice(0, 7)

/** The last months up to now, the oldest first: "2026-01", "2026-02"... */
export function lastMonths(now: Date, count: number) {
  const [year = 0, month = 1] = monthInIndia(now).split('-').map(Number)
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(year, month - count + i, 1)).toISOString().slice(0, 7))
}

/** Every month in order, with zeros for a month in which nothing was ordered. */
export function fillMonths<T extends { month: string }>(months: string[], rows: T[], nothing: Omit<T, 'month'>) {
  const byMonth = new Map(rows.map((row) => [row.month, row]))
  return months.map((month) => byMonth.get(month) ?? ({ ...nothing, month } as T))
}

/** So % and _ in a search are the letters themselves. */
export const likeText = (search: string) => `%${search.replace(/[\\%_]/g, '\\$&')}%`

/** The same address twice in a customer's orders is shown once. */
export function uniqueAddresses(addresses: { label: string; line: string; landmark: string; city: string; pincode: string }[]) {
  const texts = addresses.map(({ label, ...rest }) => ({
    label,
    text: [rest.line, rest.landmark, rest.city, rest.pincode].filter(Boolean).join(', '),
  }))
  return texts.filter((address, i) => texts.findIndex((other) => other.text.toLowerCase() === address.text.toLowerCase()) === i)
}
