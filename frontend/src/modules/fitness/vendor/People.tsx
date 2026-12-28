import { useCallback, useState } from 'react'
import { z } from 'zod'
import { bookingSchema, DAYS_AHEAD, membershipSchema, type BookingDto, type MembershipDto } from '@shared/contracts/fitness'
import { visitSchema } from '@shared/contracts/fitness/partner'
import { ActionError, PillTabs, smallButton, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { addDays, dayOf, fullDay, plural, showDay, today } from './model'
import { AskWindow, List, rupees, StatusPill, Two, useVenueApi, type VenueProps } from './parts'

const right = { label: 'Action', className: 'text-right' }
const wordsOf = ({ customer }: { customer: { name: string; phone: string } }) => `${customer.name} ${customer.phone}`

const groups = {
  current: ({ status }: MembershipDto) => status === 'active' || status === 'frozen',
  ending: ({ status, daysLeft }: MembershipDto) => status === 'active' && daysLeft <= 7,
  frozen: ({ status }: MembershipDto) => status === 'frozen',
  past: ({ status }: MembershipDto) => status === 'expired' || status === 'cancelled',
}
const groupNames = { current: 'Current', ending: 'Ending soon', frozen: 'Frozen', past: 'Past' }
type Group = keyof typeof groups

export function MembersPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const load = useCallback(() => api('/members', z.array(membershipSchema)), [api])
  const state = useLoad(load)
  const [group, setGroup] = useState<Group>('current')
  const [ending, setEnding] = useState<MembershipDto>()
  return (
    <LoadState {...state}>
      {(members) => (
        <div className="space-y-6">
          <PillTabs value={group} onChange={setGroup} tabs={(Object.keys(groups) as Group[]).map((value) => ({ value, label: groupNames[value], count: members.filter(groups[value]).length }))} />
          <List
            key={group}
            rows={members.filter(groups[group])}
            columns={['Member', 'Plan', 'Valid', 'Left', 'Paid', 'Status', right]}
            label="Search by name or phone"
            empty="No members here"
            words={wordsOf}
            cells={(m) => [
              <Two key="who" top={m.customer.name} bottom={`+91 ${m.customer.phone}`} />,
              m.plan.name,
              <Two key="valid" top={`${fullDay(m.startDay)} to ${fullDay(m.endDay)}`} bottom={[m.freeze && `Frozen ${showDay(m.freeze.from)} to ${showDay(m.freeze.to)}`, m.closedDays > 0 && `${plural(m.closedDays, 'day')} longer, you were closed`].filter(Boolean).join(' · ')} />,
              m.daysLeft ? plural(m.daysLeft, 'day') : '—',
              <Two key="paid" top={rupees(['paid', 'offline'].includes(m.paymentStatus) ? m.totalPaise : 0)} bottom={m.refundPaise ? `${rupees(m.refundPaise)} given back` : ''} />,
              <StatusPill key="status" value={m.status} />,
              groups.current(m) && (
                <div key="act" className="text-right">
                  <button type="button" className={smallButton} onClick={() => setEnding(m)}>
                    End
                  </button>
                </div>
              ),
            ]}
          />
          {ending && (
            <AskWindow
              asks title={`End the membership of ${ending.customer.name}?`} note="The member reads your reason and gets the unused days back as money. This cannot be undone." submit="End and refund"
              onClose={() => setEnding(undefined)}
              onSend={async (reason) => {
                await api(`/members/${ending.id}/end`, membershipSchema, { method: 'POST', body: { reason } })
                await state.reload()
              }}
            />
          )}
        </div>
      )}
    </LoadState>
  )
}

export function DayPassesPage({ venue }: VenueProps) {
  const api = useVenueApi(venue)
  const [view, setView] = useState<'coming' | 'past'>('coming')
  const load = useCallback(async () => {
    const day = today()
    const [from, to] = view === 'coming' ? [day, addDays(day, DAYS_AHEAD)] : [addDays(day, -DAYS_AHEAD), addDays(day, -1)]
    const passes = await api(`/day-passes?from=${from}&to=${to}`, z.array(bookingSchema))
    return view === 'coming' ? passes : passes.reverse()
  }, [api, view])
  const state = useLoad(load)
  const { run, busy, error } = useAction()
  const [cancelling, setCancelling] = useState<BookingDto>()
  const letIn = (pass: BookingDto) =>
    void run(async () => {
      await api(`/bookings/${pass.id}/check-in`, visitSchema, { method: 'POST' })
      await state.reload()
    })
  return (
    <div className="space-y-6">
      <PillTabs value={view} onChange={setView} tabs={[{ value: 'coming', label: 'Today and later' }, { value: 'past', label: `Last ${DAYS_AHEAD} days` }]} />
      <ActionError error={error} />
      <LoadState {...state}>
        {(passes) => (
          <List
            rows={passes}
            columns={['Customer', 'Day', 'Paid', 'Status', right]}
            label="Search by name or phone"
            note={venue.dayPassPaise ? `You sell a day pass for ${rupees(venue.dayPassPaise)}.` : 'You sell no day passes now. Set a price in Gym details to sell them.'}
            empty={view === 'coming' ? 'Nobody has a day pass yet' : `No day passes in the last ${DAYS_AHEAD} days`}
            words={wordsOf}
            cells={(pass) => {
              const day = dayOf(pass.startsAt)
              return [
                <Two key="who" top={pass.customer.name} bottom={`+91 ${pass.customer.phone}`} />, day === today() ? 'Today' : showDay(day), rupees(pass.totalPaise), <StatusPill key="status" value={pass.status} />,
                pass.status === 'confirmed' && day >= today() && (
                  <div key="act" className="flex justify-end gap-2">
                    {day === today() && <button type="button" disabled={busy} className={smallButton} onClick={() => letIn(pass)}>Let in</button>}
                    <button type="button" className={smallButton} onClick={() => setCancelling(pass)}>Cancel</button>
                  </div>
                ),
              ]
            }}
          />
        )}
      </LoadState>
      {cancelling && (
        <AskWindow
          asks title={`Cancel for ${cancelling.customer.name}?`} note="The customer reads your reason and gets all the money back." submit="Cancel and refund"
          onClose={() => setCancelling(undefined)}
          onSend={async (reason) => {
            await api(`/bookings/${cancelling.id}/cancel`, bookingSchema, { method: 'POST', body: { reason } })
            await state.reload()
          }}
        />
      )}
    </div>
  )
}
