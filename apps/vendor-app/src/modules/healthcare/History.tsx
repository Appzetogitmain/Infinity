import { useCallback, useState } from 'react'
import { modeNames } from '@shared/contracts/healthcare'
import { historySchema } from '@shared/contracts/healthcare/history'
import type { HistoryDto, HistoryItemDto, HistoryView } from '@shared/contracts/healthcare/history'
import { History } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Loading, Page, Row, Strong, Tag, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { dateOf, historyDays, rupees, showDate, showTime, statusNames, toneOf } from './model'
import type { HistoryPeriod } from './model'
import { useAct, useBack } from './parts'

const periods = [['today', 'Today'], ['week', '7 days'], ['month', 'This month'], ['lastMonth', 'Last month'], ['all', 'All']] as const satisfies readonly (readonly [HistoryPeriod, string])[]
const views = [['all', 'All'], ['completed', 'Completed'], ['missed', 'Cancelled or missed']] as const satisfies readonly (readonly [HistoryView, string])[]
const paidBy: Record<string, string> = { card: 'by card', cash: 'in cash', upi: 'by UPI' }

export const fetchHistory = (placeId: string, days: { from?: string; to?: string }, view: HistoryView = 'all', page = 1) =>
  api(`/healthcare/partner/places/${placeId}/history?${Object.entries({ ...days, page, view }).map(([name, value]) => `${name}=${value}`).join('&')}`, historySchema)

/** The past appointments of one clinic, and what it earned with them. */
export function HistoryPage({ placeId, placeName, onBack, onWithdraw }: { placeId: string; placeName: string; onBack: () => void; onWithdraw: () => void }) {
  const today = dateOf(useNow(60_000))
  const [period, setPeriod] = useState<HistoryPeriod>('month')
  const [view, setView] = useState<HistoryView>('all')
  const load = useCallback(() => fetchHistory(placeId, historyDays(period, today), view), [placeId, period, today, view])
  const { data: loaded, error, isLoading, reload } = useLoad(load)
  /** The later pages. They count only while the first page they belong to is on screen. */
  const [later, setLater] = useState<{ of: HistoryDto; items: HistoryItemDto[]; page: number; hasMore: boolean }>()
  const { act, busy } = useAct()
  useBack(onBack)

  const data = isLoading ? undefined : loaded
  const more = later && later.of === data ? later : undefined
  const next = async () => {
    if (!data) return
    const page = (more?.page ?? 1) + 1
    await act(async () => {
      const found = await fetchHistory(placeId, historyDays(period, today), view, page)
      setLater({ hasMore: found.hasMore, items: [...(more?.items ?? []), ...found.items], of: data, page })
    })
  }
  const items = data && [...data.items, ...(more?.items ?? [])]
  return (
    <Page onBack={onBack} onRefresh={reload} title="History & Earnings">
      <Text tone="muted">{placeName}</Text>
      <Choices inBar label="Time" onPress={setPeriod} options={periods} value={period} />
      {!data || !items ? error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <>
          <Card title="You earned">
            <Text size="title">{rupees(data.totals.earnedPaise)}</Text>
            <Line label="Fees" value={rupees(data.totals.feesPaise)} />
            <Line label="Infinity commission" value={rupees(-data.totals.commissionPaise)} />
            <Line label="You collected yourself" value={rupees(data.totals.collectedPaise)} />
            <Line label="Added to your balance" value={rupees(data.totals.balancePaise)} />
            <Text size="caption" tone="muted">{data.totals.completed} completed, {data.totals.missed} cancelled or missed. {data.totals.balancePaise < 0 ? 'Below zero is commission on fees you collected yourself.' : 'Your balance is what you can withdraw.'}</Text>
            <Button label="Balance and withdraw" onPress={onWithdraw} tone="soft" />
          </Card>
          <Heading>Appointments</Heading>
          <Choices inBar label="Show" onPress={setView} options={views} value={view} />
          {items.length === 0 && <Empty icon={History}>No past appointments in this time.</Empty>}
          {items.map((one) => <Item key={one.id} one={one} />)}
          {(more ?? data).hasMore && <Button busy={busy} label="Show more" onPress={() => void next()} tone="soft" />}
        </>
      )}
    </Page>
  )
}

const Line = ({ label, value }: { label: string; value: string }) => <Row><Fill><Text tone="muted">{label}</Text></Fill><Strong>{value}</Strong></Row>

function Item({ one }: { one: HistoryItemDto }) {
  return (
    <Box>
      <Row>
        <Fill>
          <Strong>{one.patient.name}, {one.patient.age}</Strong>
          <Text size="caption" tone="muted">{showDate(dateOf(one.startAt))}, {showTime(one.startAt)}</Text>
        </Fill>
        <Tag label={statusNames[one.status]} tone={toneOf(one.status)} />
      </Row>
      <Text>{one.title}</Text>
      <Text size="caption" tone="muted">{modeNames[one.mode]}, #{one.number}</Text>
      {one.reason ? <Text tone="muted">{one.reason}</Text> : null}
      {one.status === 'completed' || one.feesPaise > 0 ? (
        <>
          <Line label={one.status === 'completed' ? 'Fee' : 'Late fee'} value={rupees(one.feesPaise)} />
          <Line label="Commission" value={rupees(-one.commissionPaise)} />
          <Line label="You earned" value={rupees(one.earnedPaise)} />
          {one.collectedPaise > 0 && <Text size="caption" tone="muted">You collected {rupees(one.collectedPaise)} {paidBy[one.collectedBy] ?? ''}</Text>}
        </>
      ) : null}
    </Box>
  )
}
