import { useCallback } from 'react'
import { sessionSchema } from '@shared/contracts/fitness'
import { visitSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { boardSchema, cardNames } from '@shared/contracts/fitness/services'
import type { ActionId, BoardDto, CardId, Dashboard } from '@shared/contracts/fitness/services'
import { Bell, CalendarDays, CalendarPlus, CalendarX2, ClipboardList, DoorOpen, Dumbbell, Grid2x2, Hourglass, House, IndianRupee, Layers, Package, QrCode, ReceiptIndianRupee, UserPlus, Users, Wallet } from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Kpi, Kpis } from '../../dashboard'
import { Box, Button, Empty, Failed, Fill, Heading, Loading, MenuRow, Row, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { AgendaCard } from './Calendar'
import { nextDays, plural, rupees, showTime } from './model'

const sessionsSchema = z.array(sessionSchema)
const visitsSchema = z.array(visitSchema)

/** Each figure, where it comes from, and what it means. */
const cards: Record<Exclude<CardId, 'requests'>, { icon: LucideIcon; note: string; value: (board: BoardDto) => number; money?: boolean }> = {
  revenue: { icon: IndianRupee, money: true, note: 'Online, today', value: ({ revenuePaise }) => revenuePaise },
  members: { icon: Users, note: 'Frozen ones included', value: ({ members }) => members },
  attendance: { icon: DoorOpen, note: 'Checked in today', value: ({ attendance }) => attendance },
  classes: { icon: CalendarDays, note: 'In the next 7 days', value: ({ classes }) => classes },
  appointments: { icon: Dumbbell, note: 'In the next 7 days', value: ({ appointments }) => appointments },
  home_visits: { icon: House, note: 'In the next 7 days', value: ({ homeVisits }) => homeVisits },
  courts: { icon: Grid2x2, note: 'In the next 7 days', value: ({ courts }) => courts },
  expiring: { icon: Hourglass, note: 'End within 7 days', value: ({ expiring }) => expiring },
  due: { icon: Wallet, money: true, note: 'Infinity owes you', value: ({ duePaise }) => duePaise },
}
const actions: Record<ActionId, [LucideIcon, string, string]> = {
  scan: [QrCode, 'Scan or type a code', 'Let someone in, or start a session'],
  add_member: [UserPlus, 'Add a member', 'Sell a plan at the desk'],
  offline_sale: [ReceiptIndianRupee, 'Offline sale', 'Class, court, session or package for cash or UPI'],
  new_class: [CalendarPlus, 'Schedule a class', 'Once or every week'],
  new_batch: [Layers, 'Start a batch', 'A course with fixed dates and one fee'],
  new_offer: [Package, 'Create a package', 'Sessions, packs and free trials'],
  block_slot: [CalendarX2, 'Manage availability', 'Hours, prices and blocked days of courts and trainers'],
}

/** Today at a glance. What is shown follows from the services and the role. */
export function Home({ venue, dashboard, hasDesk, onAction, onCard, onOpen }: {
  venue: OwnedVenueDto
  dashboard: Dashboard
  hasDesk: boolean
  onAction: (id: ActionId) => void
  onCard: (id: CardId) => void
  onOpen: (id: string) => void
}) {
  const path = `/fitness/partner/venues/${venue.id}`
  const load = useCallback(async () => {
    const [today] = nextDays(1)
    const [board, sessions, visits] = await Promise.all([
      api(`${path}/board`, boardSchema), api(`${path}/sessions?from=${today}&to=${today}`, sessionsSchema), hasDesk ? api(`${path}/visits`, visitsSchema) : [],
    ])
    return { board, sessions, visits }
  }, [hasDesk, path])
  const { data, error, reload } = useLoad(load, 30_000, `fitness:home:${venue.id}`)
  const shown = dashboard.cards.filter((id): id is keyof typeof cards => id !== 'requests')
  const requests = data?.board.requests ?? 0
  return (
    <>
      {requests > 0 && (
        <Box alert onPress={() => onCard('requests')}>
          <Row>
            <Bell size={18} />
            <Fill>
              <Strong>{plural(requests, 'request')} waiting for your answer</Strong>
              <Text tone="muted">Accept or decline, or it ends by itself.</Text>
            </Fill>
          </Row>
        </Box>
      )}
      <Kpis>
        {shown.map((id) => {
          const { icon, money = false, note, value } = cards[id]
          return <Kpi {...(money ? { format: rupees, money } : {})} icon={icon} key={id} label={cardNames[id]} note={id === 'revenue' && data?.board.offlinePaise ? `and ${rupees(data.board.offlinePaise)} at the desk` : note} value={data && value(data.board)} />
        })}
      </Kpis>
      {dashboard.actions[0] === 'scan' && <Button icon={QrCode} label="Check someone in" onPress={() => onAction('scan')} />}
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      <Heading>Quick actions</Heading>
      <Box>
        {dashboard.actions.filter((id) => id !== 'scan').map((id) => {
          const [icon, title, sub] = actions[id]
          return <MenuRow icon={icon} key={id} onPress={() => onAction(id)} sub={sub} title={title} />
        })}
      </Box>
      {data && (
        <>
          <Heading>Today</Heading>
          {data.sessions.length ? data.sessions.map((session) => <AgendaCard key={session.id} onPress={() => onOpen(session.id)} session={session} />) : <Empty icon={ClipboardList}>Nothing on the calendar today.</Empty>}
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
