import { Plus, X } from 'lucide-react'
import { weekdays, type OpeningHours } from '@shared/contracts/food'
import { control, IconButton, PillTabs, smallButton, Switch } from '../../../admin/look'

const usual = { open: '09:00', close: '22:00' }
const MAX_SLOTS = 5

/** 21:30 is "9:30 pm". */
export function clock12(time: string) {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'am' : 'pm'}`
}

/** The opening hours of one day in words. No hours at all means always open. */
export function dayHours(hours: OpeningHours, day: (typeof weekdays)[number]) {
  if (!Object.keys(hours).length) return 'Open all day'
  return (hours[day] ?? []).map(({ open, close }) => `${clock12(open)} – ${clock12(close)}`).join(', ') || 'Closed'
}

/** Hours that say nothing would mean "always open", so at least one day must be open. */
export const hoursProblem = (hours: OpeningHours) =>
  Object.keys(hours).length && !weekdays.some((day) => hours[day]?.length) ? 'Open the restaurant on at least one day.' : ''

/** The opening hours, day by day. An open day has up to five times, such as lunch and dinner. */
export function HoursEditor({ hours, onChange }: { hours: OpeningHours; onChange: (hours: OpeningHours) => void }) {
  const isAlways = !Object.keys(hours).length
  return (
    <div className="space-y-4">
      <PillTabs
        value={isAlways ? 'always' : 'hours'}
        onChange={(mode) => {
          if (mode === 'always') onChange({})
          else if (isAlways) onChange(Object.fromEntries(weekdays.map((day) => [day, [usual]])))
        }}
        tabs={[
          { value: 'always', label: 'Always open' },
          { value: 'hours', label: 'Set hours' },
        ]}
      />
      {!isAlways && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {weekdays.map((day) => {
            const slots = hours[day] ?? []
            const set = (next: typeof slots) => onChange({ ...hours, [day]: next })
            return (
              <li key={day} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Switch label={`Open on ${day}`} on={slots.length > 0} onChange={(on) => set(on ? [usual] : [])} />
                <span className="w-24 text-sm font-medium text-slate-700">{day}</span>
                {!slots.length && <span className="text-sm text-slate-400">Closed</span>}
                {slots.map((slot, index) => {
                  const change = (part: Partial<typeof slot>) => set(slots.map((each, i) => (i === index ? { ...each, ...part } : each)))
                  return (
                    <span key={index} className="flex items-center gap-2 text-sm text-slate-500">
                      <input type="time" required aria-label={`${day}, opens at`} value={slot.open} onChange={(e) => change({ open: e.target.value })} className={`${control} h-9 px-2`} />
                      to
                      <input type="time" required aria-label={`${day}, closes at`} value={slot.close} onChange={(e) => change({ close: e.target.value })} className={`${control} h-9 px-2`} />
                      {slots.length > 1 && <IconButton icon={X} tone="grey" label={`Remove this time on ${day}`} onClick={() => set(slots.filter((_, i) => i !== index))} />}
                    </span>
                  )
                })}
                {slots.length > 0 && slots.length < MAX_SLOTS && (
                  <button type="button" className={smallButton} onClick={() => set([...slots, usual])}>
                    <Plus className="inline size-3" /> Add time
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-slate-500">
        {isAlways ? 'Customers can order at any time while the restaurant accepts orders.' : 'A closing time before the opening time runs past midnight.'}
      </p>
    </div>
  )
}
