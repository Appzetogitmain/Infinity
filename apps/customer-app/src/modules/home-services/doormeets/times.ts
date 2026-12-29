/** "14:00" or "02:00 PM" on a day, as the time Infinity books. */
export function timeOn(date: string, start: string) {
  const [, hour = '0', minute = '0', half = ''] = /(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(start) ?? []
  const day = new Date(date)
  day.setHours((Number(hour) % (half ? 12 : 24)) + (/pm/i.test(half) ? 12 : 0), Number(minute), 0, 0)
  return day.toISOString()
}

/** The time of day as "09:30". */
export const clock = (time: string) => {
  const d = new Date(time)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Minutes after midnight as "09:30 AM". */
export const amPm = (minutes: number) => {
  const hour = Math.floor(minutes / 60)
  return `${String(hour % 12 || 12).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${hour % 24 >= 12 ? 'PM' : 'AM'}`
}

/** Each category is a booking of its own, as another professional comes. */
export function byCategory<T extends { categoryId: string }>(lines: T[]) {
  const groups = new Map<string, T[]>()
  for (const line of lines) groups.set(line.categoryId, [...(groups.get(line.categoryId) ?? []), line])
  return [...groups.values()]
}
