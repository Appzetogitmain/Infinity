import { useCallback } from 'react'
import { CalendarDays, ClipboardList, DoorOpen, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { sessionSchema } from '@shared/contracts/fitness'
import { venueSummarySchema, visitSchema } from '@shared/contracts/fitness/partner'
import { Panel, Pill, StatCards } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { plural, showTime, today } from './model'
import { Two, useVenueApi, type VenueProps } from './parts'

/** Today at a glance: figures, the classes of the day and who came in. */
export function HomePage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(async () => {
    const day = today()
    const [summary, sessions, visits] = await Promise.all([
      api('/summary', venueSummarySchema), api(`/sessions?from=${day}&to=${day}`, z.array(sessionSchema)), api('/visits', z.array(visitSchema)),
    ])
    return { summary, sessions, visits }
  }, [api])
  const state = useLoad(load)
  return (
    <LoadState {...state}>
      {({ summary, sessions, visits }) => (
        <div className="space-y-6">
          <StatCards
            stats={[
              { label: 'Classes today', value: summary.classesToday, icon: CalendarDays },
              { label: 'Bookings today', value: summary.bookingsToday, note: 'Classes and day passes', icon: ClipboardList, tone: 'violet' },
              { label: 'Visits today', value: summary.visitsToday, note: 'Checked in so far', icon: DoorOpen, tone: 'green' },
              { label: 'Active members', value: summary.activeMembers, note: `${summary.frozenMembers} frozen`, icon: Users, tone: 'amber' },
            ]}
          />
          {summary.endingSoon > 0 && (
            <Link to="/vendor/fitness/members" className="block rounded-2xl border border-amber-200 bg-amber-50 px-6 py-4 text-sm text-amber-800">
              <b>{plural(summary.endingSoon, 'membership')} ending in 7 days.</b> Remind them to renew in the Infinity app.
            </Link>
          )}
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title="Today's classes">
              {!sessions.length && <p className="text-sm text-slate-500">No classes today.</p>}
              <ul className="divide-y divide-slate-100">
                {sessions.map((one) => (
                  <li key={one.id}>
                    <Link to={`/vendor/fitness/classes?class=${one.id}`} className="flex items-center justify-between gap-4 py-3 text-sm hover:bg-slate-50">
                      <Two top={one.name} bottom={`${showTime(one.startsAt)} · ${one.trainerName}`} />
                      {one.status === 'cancelled' ? <Pill tone="red">Cancelled</Pill> : <Pill tone={one.placesLeft ? 'green' : 'amber'}>{one.capacity - one.placesLeft}/{one.capacity}</Pill>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="Came in today">
              {!visits.length && <p className="text-sm text-slate-500">Nobody has checked in yet.</p>}
              <ul className="divide-y divide-slate-100">
                {visits.map((visit) => (
                  <li key={visit.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <Two top={visit.people > 1 ? `${visit.customerName} + ${visit.people - 1}` : visit.customerName} bottom={visit.what} />
                    <span className="text-slate-500">{showTime(visit.at)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </LoadState>
  )
}
