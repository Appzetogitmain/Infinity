import { useState } from 'react'
import { control, Field, smallControl } from '../../../admin/look'
import { useDays } from './parts'

const periods = { overall: 'All Time', today: 'Today', week: 'This Week', month: 'This Month', year: 'This Year', dates: 'Choose dates' }
export type Period = keyof typeof periods

const DAY = 86_400_000
const dayInIndia = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date)

/** The first and the last day of a period, as days in India. A week starts on Sunday. */
function daysOf(period: Period): Record<string, string> {
  const to = dayInIndia(new Date())
  if (period === 'today') return { from: to, to }
  if (period === 'month') return { from: `${to.slice(0, 7)}-01`, to }
  if (period === 'year') return { from: `${to.slice(0, 4)}-01-01`, to }
  if (period === 'week') {
    const today = new Date(`${to}T00:00:00Z`)
    return { from: new Date(today.getTime() - today.getUTCDay() * DAY).toISOString().slice(0, 10), to }
  }
  return {}
}

/** The "Time" filter of the reports. `query` is for the address of a request: "" or "from=...&to=...". */
export function usePeriod() {
  const [period, setPeriod] = useState<Period>('overall')
  const days = useDays()
  const selectOf = (className: string) => (
    <select aria-label="Time" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={className}>
      {Object.entries(periods).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  )
  return {
    select: <Field label="Time">{selectOf(control)}</Field>,
    /** Without a label, to stand beside a heading. */
    smallSelect: selectOf(smallControl),
    /** The two dates to fill in, only for "Choose dates". */
    picker: period === 'dates' && days.picker,
    query: period === 'dates' ? days.query : new URLSearchParams(daysOf(period)).toString(),
    label: periods[period],
    isSet: period !== 'overall',
    reset: () => setPeriod('overall'),
  }
}
