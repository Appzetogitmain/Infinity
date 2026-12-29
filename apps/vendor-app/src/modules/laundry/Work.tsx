import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { orderCardSchema, preferenceNames, quantityText, stageNames, stagesOf } from '@shared/contracts/laundry'
import type { ItemStage } from '@shared/contracts/laundry'
import { calendarSchema, workItemSchema } from '@shared/contracts/laundry/partner'
import { CalendarDays, ClipboardList, WashingMachine } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Loading, Page, Row, SearchBox, Segment, Strong, Tag, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { dayOf, dayText, laterStages, nextDays, shopStateNames, toneOf, windowText } from './model'
import { OrderRow, changeOrder, useAct, useToday } from './parts'
import type { Shop } from './parts'

type Shell = { shop: Shop; tabs: ReactNode; onOpen: (id: string) => void }

/* ---------- Orders ---------- */

const listSchema = z.array(orderCardSchema)
const groups = [['new', 'New'], ['pickup', 'Coming in'], ['received', 'To inspect'], ['approval', 'Approval'], ['processing', 'In work'], ['ready', 'Ready'], ['out', 'Out'], ['visits', 'Visits'], ['late', 'Late'], ['done', 'Completed'], ['cancelled', 'Cancelled']] as const
export type Group = (typeof groups)[number][0]

export function OrdersPage({ shop, tabs, onOpen, start, title }: Shell & { start: Group; title: string }) {
  const [group, setGroup] = useState<Group>(start)
  const [search, setSearch] = useState('')
  const load = useCallback(() => api(`${shop.path}/orders?group=${group}&search=${encodeURIComponent(search.trim())}`, listSchema), [group, search, shop.path])
  const { data, error, isLoading, reload } = useLoad(load, 15_000)
  return (
    <Page onRefresh={reload} tabs={tabs} tail={<Choices inBar label="Show" onPress={setGroup} options={groups} value={group} />} title={title}>
      <SearchBox label="Order number, name or phone" onChange={setSearch} value={search} />
      {isLoading && !data ? <Loading /> : !data ? <Failed error={error ?? ''} onRetry={() => void reload()} /> : data.length ? data.map((order) => <OrderRow key={order.id} onOpen={onOpen} order={order} />) : <Empty icon={ClipboardList}>Nothing here right now.</Empty>}
    </Page>
  )
}

/* ---------- The work in the shop ---------- */

const workSchema = z.array(workItemSchema)
/** Work in the shop and, for a shop that has both, the calendar of visits and fittings. */
export function WorkPage({ shop, tabs, onOpen, hasCalendar, title }: Shell & { hasCalendar: boolean; title: string }) {
  const [part, setPart] = useState<'work' | 'calendar'>('work')
  const head = hasCalendar ? <Segment onChange={setPart} options={[['work', 'In work'], ['calendar', 'Calendar']] as const} value={part} /> : undefined
  return part === 'calendar' ? <CalendarPage head={head} onOpen={onOpen} shop={shop} tabs={tabs} title={title} /> : <Board head={head} onOpen={onOpen} shop={shop} tabs={tabs} title={title} />
}

function Board({ shop, tabs, onOpen, head, title }: Shell & { head: ReactNode; title: string }) {
  const load = useCallback(() => api(`${shop.path}/work`, workSchema), [shop.path])
  const { data, error, reload } = useLoad(load, 15_000, `laundry:work:${shop.id}`)
  const { act, busy } = useAct()
  const [stage, setStage] = useState<ItemStage | 'all'>('all')
  const today = useToday()
  const stages = [...new Set(data?.map(({ item }) => item.stage) ?? [])]
  const shown = data?.filter(({ item }) => stage === 'all' || !stages.includes(stage) || item.stage === stage) ?? []
  const move = (orderId: string, itemId: string, to: ItemStage) => void act(async () => {
    await changeOrder(shop, `/orders/${orderId}/items/${itemId}/move`, { to })
    await reload()
  })
  return (
    <Page onRefresh={reload} tabs={tabs} tail={head} title={title}>
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : !data.length ? <Empty icon={WashingMachine}>Nothing is in work. Orders come here when the customer has agreed and you have started.</Empty> : (
        <>
          <Choices label="Step" onPress={setStage} options={[['all', `All (${data.length})`] as const, ...stages.map((one) => [one, `${stageNames[one]} (${data.filter(({ item }) => item.stage === one).length})`] as const)]} value={stages.includes(stage as ItemStage) ? stage : 'all'} />
          {shown.map(({ dueAt, isExpress, item, note, number, orderId, preferences }) => {
            const [next] = laterStages(stagesOf(item.service), item.stage)
            return (
              <Box alert={Date.parse(dueAt) < Date.parse(`${today}T00:00:00Z`)} key={item.id}>
                <Row>
                  <Fill><Strong>{`${item.name}${item.tag ? ` · ${item.tag}` : ''}`}</Strong><Text size="caption" tone="muted">{`#${number}${item.bagCode ? ` · ${item.bagCode}` : ''} · ${quantityText(item.accepted ?? item.declared, item.unit)}${item.received > 1 ? ` · ${item.received} pcs` : ''}`}</Text></Fill>
                  {isExpress && <Tag label="Express" tone="warning" />}<Tag label={item.isChecked ? 'Checked' : stageNames[item.stage]} tone={item.isRework ? 'danger' : item.isChecked ? 'success' : 'info'} />
                </Row>
                <Text size="caption">{`Due ${windowText(dueAt, today)}`}</Text>
                {preferences.length > 0 && <Text size="caption">{preferences.map((id) => preferenceNames[id]).join(', ')}</Text>}
                {(item.condition || note) !== '' && <Text size="caption" tone="muted">{[item.condition, note].filter(Boolean).join(' · ')}</Text>}
                <Row>
                  {next && shop.may('work') && <Fill><Button busy={busy} label={next === 'quality_check' ? 'To the quality check' : `Next: ${stageNames[next]}`} onPress={() => move(orderId, item.id, next)} /></Fill>}
                  <Fill><Button label={item.stage === 'quality_check' && !item.isChecked && shop.may('quality') ? 'Check it' : 'Open'} onPress={() => onOpen(orderId)} tone="soft" /></Fill>
                </Row>
              </Box>
            )
          })}
        </>
      )}
    </Page>
  )
}

/* ---------- Visits and fittings ---------- */

export function CalendarPage({ shop, tabs, onOpen, head, title, onBack }: { shop: Shop; tabs?: ReactNode; onOpen: (id: string) => void; head?: ReactNode; title: string; onBack?: () => void }) {
  const now = useNow(60_000)
  const today = dayOf(now)
  const last = nextDays(1, now, 20)[0]!
  const load = useCallback(() => api(`${shop.path}/calendar?from=${today}&to=${last}`, calendarSchema), [last, shop.path, today])
  const { data, error, reload } = useLoad(load, 30_000, `laundry:calendar:${shop.id}`)
  const days = [...new Set([...(data?.visits ?? []), ...(data?.appointments ?? [])].map(({ startAt }) => dayOf(startAt)))].sort()
  return (
    <Page {...(onBack ? { onBack } : {})} onRefresh={reload} tabs={tabs} tail={head} title={title}>
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : !days.length ? <Empty icon={CalendarDays}>No visit or fitting in the next three weeks.</Empty> : days.map((day) => [
        <Heading key={day}>{dayText(day, today)}</Heading>,
        ...data.visits.filter(({ startAt }) => dayOf(startAt) === day).map((visit) => (
          <Box key={visit.id} onPress={() => onOpen(visit.id)}>
            <Row><Fill><Strong>{windowText(visit.startAt, today).split(', ')[1]}</Strong></Fill><Tag label={shopStateNames[visit.status]} tone={toneOf(visit)} /></Row>
            <Text>{`${visit.title} · ${visit.customerName}`}</Text><Text size="caption" tone="muted">{visit.address}</Text>
            {!visit.assignedStaffId && shop.may('manage') && <Text size="caption" tone="danger">Nobody has this visit yet</Text>}
          </Box>
        )),
        ...data.appointments.filter(({ startAt }) => dayOf(startAt) === day).map((one) => (
          <Box key={one.id} onPress={() => onOpen(one.orderId)}>
            <Row><Fill><Strong>{windowText(one.startAt, today).split(', ')[1]}</Strong></Fill><Tag label={one.kind === 'fitting' ? 'Fitting' : 'Measuring'} tone="info" /></Row>
            <Text>{`#${one.number} · ${one.customerName}`}</Text><Text size="caption" tone="muted">{one.place === 'home' ? 'At the customer' : 'In the shop'}</Text>
          </Box>
        )),
      ])}
    </Page>
  )
}
