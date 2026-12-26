import { useCallback } from 'react'
import { venueSummarySchema, visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { sessionSchema } from '@shared/contracts/fitness'
import { CalendarDays, ClipboardList, DoorOpen, Users } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Kpi, Kpis } from '../../dashboard'
import { Box, Button, Empty, Failed, Fill, Heading, Loading, Row, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { SessionCard } from './Classes'
import { nextDays, plural, showTime } from './model'

const sessionsSchema = z.array(sessionSchema)
const visitsSchema = z.array(visitSchema)

/** Today at a glance: figures, the classes of the day and who came in. */
export function Home({ venue, onClass, onDoor, onMembers }: {
  venue: OwnedVenueDto
  onClass: (id: string) => void
  onDoor: () => void
  onMembers: () => void
}) {
  const path = `/fitness/partner/venues/${venue.id}`
  const load = useCallback(async () => {
    const [today] = nextDays(1)
    const [summary, sessions, visits] = await Promise.all([
      api(`${path}/summary`, venueSummarySchema),
      api(`${path}/sessions?from=${today}&to=${today}`, sessionsSchema),
      api(`${path}/visits`, visitsSchema),
    ])
    return { sessions, summary, visits }
  }, [path])
  const { data, error, reload } = useLoad(load, 30_000, `fitness:home:${venue.id}`)

  return (
    <>
      <Kpis>
        <Kpi icon={CalendarDays} label="Classes today" note="On your timetable" tone="blue" value={data?.summary.classesToday} />
        <Kpi icon={ClipboardList} label="Bookings today" note="Classes and day passes" tone="violet" value={data?.summary.bookingsToday} />
        <Kpi icon={DoorOpen} label="Visits today" note="Checked in so far" tone="green" value={data?.summary.visitsToday} />
        <Kpi icon={Users} label="Active members" note={data ? `${data.summary.frozenMembers} frozen` : ''} tone="orange" value={data?.summary.activeMembers} />
      </Kpis>
      <Button icon={DoorOpen} label="Check someone in" onPress={onDoor} />
      {data && data.summary.endingSoon > 0 && (
        <Box onPress={onMembers}>
          <Strong>{plural(data.summary.endingSoon, 'membership')} ending in 7 days</Strong>
          <Text tone="muted">Remind them to renew in the Infinity app.</Text>
        </Box>
      )}
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && (
        <>
          <Heading>{"Today's classes"}</Heading>
          {data.sessions.length ? (
            data.sessions.map((session) => <SessionCard key={session.id} onPress={() => onClass(session.id)} session={session} />)
          ) : (
            <Empty icon={CalendarDays}>No classes today.</Empty>
          )}
          {data.visits.length > 0 && (
            <>
              <Heading>Came in today</Heading>
              <Box>
                {data.visits.slice(0, 20).map((visit) => (
                  <Row key={visit.id}>
                    <Fill>
                      <Strong>{visit.customerName}{visit.people > 1 ? ` + ${visit.people - 1}` : ''}</Strong>
                      <Text size="caption" tone="muted">{visit.what}</Text>
                    </Fill>
                    <Text size="caption" tone="muted">{showTime(visit.at)}</Text>
                  </Row>
                ))}
              </Box>
            </>
          )}
        </>
      )}
    </>
  )
}
