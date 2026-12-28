import { useCallback, useState } from 'react'
import { Linking } from 'react-native'
import { saleSchema } from '@shared/contracts/beauty'
import type { SaleDto } from '@shared/contracts/beauty'
import { PackageOpen, Phone } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Link, Loading, Page, Row, Sheet, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { saleList, salonPath } from './data'
import { dateOf, isSaleOpen, rupees, saleNames, saleTone, showDay } from './model'
import { ReasonSheet, useAct, useToday } from './parts'

const filters = [['open', 'Open'], ['all', 'All']] as const
const ways = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']] as const
type Open = { name: 'cancel' | 'give'; sale: SaleDto }

/** What customers bought besides visits: to pack, to hand over, or to pay back. */
export function OrdersPage({ salonId, onBack }: { salonId: string; onBack: () => void }) {
  const base = `${salonPath(salonId)}/sales`
  const load = useCallback(() => api(`${base}?limit=200`, saleList), [base])
  const { data, error, reload } = useLoad(load, 20_000)
  const { act, busy } = useAct()
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('open')
  const [open, setOpen] = useState<Open>()
  const today = useToday()
  const send = async (sale: SaleDto, to: string, body: object = {}) => {
    await act(async () => {
      await api(`${base}/${sale.id}/${to}`, saleSchema, { body, method: 'POST' })
      setOpen(undefined)
    })
    await reload()
  }
  const shown = data?.filter((sale) => filter === 'all' || isSaleOpen(sale))
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={
        open?.name === 'cancel' ? (
          <ReasonSheet
            action="Cancel the order"
            busy={busy}
            note={open.sale.kind === 'plan' ? 'The customer gets back the visits that are not used.' : 'The customer gets back everything they paid.'}
            onClose={() => setOpen(undefined)}
            onSend={(reason) => void send(open.sale, 'cancel', { reason })}
            title="Cancel this order?"
          />
        ) : open ? (
          <GiveSheet busy={busy} onClose={() => setOpen(undefined)} onSend={(paidBy) => void send(open.sale, 'hand-over', { paidBy })} sale={open.sale} />
        ) : undefined
      }
      title="Orders"
    >
      <Choices label="Show" onPress={setFilter} options={filters} value={filter} />
      {!shown ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : !shown.length ? <Empty icon={PackageOpen}>Nothing here now.</Empty> : null}
      {shown?.map((sale) => (
        <Box alert={sale.status === 'placed'} key={sale.id}>
          <Row>
            <Fill><Strong>{sale.name}</Strong></Fill>
            <Tag label={saleNames[sale.status]} tone={saleTone(sale.status)} />
          </Row>
          <Text>{sale.customer.name || 'Customer'} · {rupees(sale.totalPaise)}{sale.duePaise ? ` · ${rupees(sale.duePaise)} to collect` : ''}</Text>
          {sale.kind === 'product' && sale.lines.map((line) => <Text key={line.name}>{line.quantity} × {line.name}</Text>)}
          {sale.sessions.map((session) => (
            <Text key={`${session.serviceId} ${session.optionId}`} size="caption" tone="muted">{session.name} ({session.option}): {session.left} left, {session.booked} booked, {session.used} used</Text>
          ))}
          <Text size="caption" tone="muted">
            #{sale.number} · {showDay(dateOf(sale.createdAt), today)}{sale.startsAt ? ` · starts ${showDay(dateOf(sale.startsAt), today)}` : ''}{sale.kind === 'plan' && sale.expiresAt ? ` · until ${showDay(dateOf(sale.expiresAt), today)}` : ''}
          </Text>
          {sale.reason ? <Text size="caption" tone="muted">{sale.reason}</Text> : null}
          {sale.status === 'placed' && <Button busy={busy} label="Packed and ready" onPress={() => void send(sale, 'ready')} />}
          {sale.status === 'ready' && <Button busy={busy} label="Hand it over" onPress={() => (sale.duePaise ? setOpen({ name: 'give', sale }) : void send(sale, 'hand-over'))} />}
          {isSaleOpen(sale) && (
            <Row>
              {sale.customer.phone ? <Button icon={Phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${sale.customer.phone}`)} tone="soft" /> : null}
              <Link danger disabled={busy} label="Cancel" onPress={() => setOpen({ name: 'cancel', sale })} />
            </Row>
          )}
        </Box>
      ))}
    </Page>
  )
}

function GiveSheet({ sale, busy, onClose, onSend }: { sale: SaleDto; busy: boolean; onClose: () => void; onSend: (paidBy: string) => void }) {
  const [paidBy, setPaidBy] = useState<(typeof ways)[number][0]>()
  return (
    <Sheet onClose={onClose} title={`Collect ${rupees(sale.duePaise)}`}>
      <Choices label="How did the customer pay?" onPress={setPaidBy} options={ways} value={paidBy} />
      <Button busy={busy} disabled={!paidBy} label="Paid and handed over" onPress={() => onSend(paidBy!)} />
    </Sheet>
  )
}
