import { useCallback, useState } from 'react'
import { isSlot, kindNames, sessionSchema } from '@shared/contracts/fitness'
import type { SessionDto } from '@shared/contracts/fitness'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { groupOf, serviceOf } from '@shared/contracts/fitness/services'
import { CalendarDays } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Empty, Failed, Fill, Loading, Row, Segment, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { DayPicker, SessionCard } from './Classes'
import { PAST_WEEKS, TIMETABLE_WEEKS, nextDays, rupees, showTime } from './model'

const listSchema = z.array(sessionSchema)

/** A class, an hour with a trainer or a court: one card for each, in one calendar. */
export function AgendaCard({ session, onPress }: { session: SessionDto; onPress: () => void }) {
  if (!isSlot(session.category)) return <SessionCard onPress={onPress} session={session} />
  return (
    <Box onPress={onPress}>
      <Row>
        <Fill>
          <Strong>{showTime(session.startsAt)} · {session.name}</Strong>
          <Text size="caption" tone="muted">{session.lengthMinutes} min · {session.pricePaise ? rupees(session.pricePaise) : 'From a package'}</Text>
        </Fill>
        <Tag label={session.status === 'cancelled' ? 'Cancelled' : kindNames[session.category]} tone={session.status === 'cancelled' ? 'danger' : 'info'} />
      </Row>
    </Box>
  )
}

const filters = [['all', 'All'], ['classes', 'Classes'], ['appointments', 'Training'], ['courts', 'Courts']] as const
type Filter = (typeof filters)[number][0]

/** Everything of a day in one list, whichever service it belongs to. */
export function Calendar({ venue, groups, onOpen }: { venue: OwnedVenueDto; groups: ReadonlySet<string>; onOpen: (id: string) => void }) {
  const [day, setDay] = useState(() => nextDays(1)[0]!)
  const [filter, setFilter] = useState<Filter>('all')
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/sessions?from=${day}&to=${day}`, listSchema), [venue.id, day])
  const { data, error, isLoading, reload } = useLoad(load, 30_000)
  const options = filters.filter(([id]) => id === 'all' || groups.has(id))
  const groupIn = ({ category }: SessionDto) => {
    const group = groupOf(serviceOf(category) ?? 'yoga')
    return group === 'membership' ? 'classes' : group
  }
  const shown = data?.filter((one) => filter === 'all' || groupIn(one) === filter) ?? []
  return (
    <>
      <DayPicker first={-PAST_WEEKS} label="Day" last={TIMETABLE_WEEKS} onChange={setDay} value={day} />
      {options.length > 2 && <Segment onChange={setFilter} options={options} value={filter} />}
      {isLoading ? (
        <Loading />
      ) : error && !data ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : shown.length ? (
        shown.map((session) => <AgendaCard key={session.id} onPress={() => onOpen(session.id)} session={session} />)
      ) : (
        <Empty icon={CalendarDays}>Nothing on this day.</Empty>
      )}
    </>
  )
}
