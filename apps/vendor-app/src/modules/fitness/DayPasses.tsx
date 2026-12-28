import { useCallback, useState } from 'react'
import { DAYS_AHEAD, bookingSchema } from '@shared/contracts/fitness'
import type { BookingDto } from '@shared/contracts/fitness'
import { visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { Ticket } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Segment, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { dayOf, describeBooking, nextDays, rupees, showDay } from './model'

const listSchema = z.array(bookingSchema)
const views = [['coming', 'Today and later'], ['past', 'Last 30 days']] as const

/** Everyone with a paid day pass. They can be let in here too, when their phone shows no code. */
export function DayPassesPage({ venue, onBack }: { venue: OwnedVenueDto; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}`
  const [view, setView] = useState<(typeof views)[number][0]>('coming')
  const load = useCallback(async () => {
    const days = view === 'coming' ? nextDays(DAYS_AHEAD + 1) : nextDays(DAYS_AHEAD, new Date(), -DAYS_AHEAD)
    const passes = await api(`${path}/day-passes?from=${days[0]}&to=${days.at(-1)}`, listSchema)
    return view === 'coming' ? passes : passes.reverse()
  }, [path, view])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  const say = useSay()
  const [busy, run] = useBusy()
  const [cancelling, setCancelling] = useState<BookingDto>()
  const [reason, setReason] = useState('')
  const [today] = nextDays(1)

  const act = (action: () => Promise<unknown>, done: string) =>
    run(async () => {
      try {
        await action()
        say(done, 'success')
        setCancelling(undefined)
        setReason('')
      } catch (e) {
        say(messageOf(e))
      }
      await reload()
    })

  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        cancelling && (
          <Sheet onClose={() => setCancelling(undefined)} title={`Cancel for ${cancelling.customer.name}?`}>
            <Text tone="muted">The customer reads your reason and gets all the money back.</Text>
            <Input label="Reason" maxLength={300} multiline onChangeText={setReason} value={reason} />
            <Button
              busy={busy}
              disabled={reason.trim().length < 3}
              label="Cancel and refund"
              onPress={() => void act(() => api(`${path}/bookings/${cancelling.id}/cancel`, bookingSchema, { body: { reason }, method: 'POST' }), 'Cancelled. The money goes back to the customer.')}
              tone="danger"
            />
          </Sheet>
        )
      }
      title="Day passes"
    >
      <Segment onChange={setView} options={views} value={view} />
      {!venue.dayPassPaise && <Text tone="muted">You sell no day passes now. Set a price in Gym details to sell them.</Text>}
      {isLoading ? (
        <Loading />
      ) : error && !data ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : data?.length ? (
        data.map((pass) => {
          const [label, tone] = describeBooking(pass.status)
          const day = dayOf(pass.startsAt)
          return (
            <Box key={pass.id}>
              <Row>
                <Fill>
                  <Strong>{pass.customer.name}</Strong>
                  <Text size="caption" tone="muted">+91 {pass.customer.phone} · {rupees(pass.totalPaise)}</Text>
                  <Text size="caption" tone="muted">{day === today ? 'Today' : showDay(day)}</Text>
                </Fill>
                <Tag label={label} tone={tone} />
              </Row>
              {pass.status === 'confirmed' && day >= today! && (
                <Row>
                  {day === today && (
                    <Link disabled={busy} label="Let in" onPress={() => void act(() => api(`${path}/bookings/${pass.id}/check-in`, visitSchema, { method: 'POST' }), 'Checked in.')} />
                  )}
                  <Link danger disabled={busy} label="Cancel" onPress={() => setCancelling(pass)} />
                </Row>
              )}
            </Box>
          )
        })
      ) : (
        <Empty icon={Ticket}>{view === 'coming' ? 'Nobody has a day pass yet.' : 'No day passes in the last 30 days.'}</Empty>
      )}
    </Page>
  )
}
