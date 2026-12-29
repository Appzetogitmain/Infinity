import { useCallback, useState } from 'react'
import { Linking } from 'react-native'
import { saleSchema } from '@shared/contracts/beauty'
import type { SaleDto } from '@shared/contracts/beauty'
import { Bike, GraduationCap, PackageOpen, Phone, ShoppingBag, Ticket } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Segment, Sheet, Strong, Tag, Text, Thumb } from '../../ui'
import { useLoad } from '../../useLoad'
import { saleList, salonPath } from './data'
import { dateOf, isOut, isSaleOpen, rupees, saleNames, saleTone, showDay } from './model'
import { ReasonSheet, useAct, useToday } from './parts'

const kindIcons = { course: GraduationCap, plan: Ticket, product: ShoppingBag } as const
const ways = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']] as const
type Open = { name: 'cancel' | 'give'; sale: SaleDto }

/** What customers bought besides visits: to pack, to hand over, or to pay back. */
export function OrdersPage({ salonId, only, onBack }: { salonId: string; /** Shows just this order. */ only?: string | undefined; onBack: () => void }) {
  const base = `${salonPath(salonId)}/sales`
  const load = useCallback(() => api(`${base}?limit=200`, saleList), [base])
  const { data, error, reload } = useLoad(load, 20_000)
  const { act, busy } = useAct()
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  const [open, setOpen] = useState<Open>()
  const today = useToday()
  const send = async (sale: SaleDto, to: string, body: object = {}, done = '') => {
    await act(async () => {
      await api(`${base}/${sale.id}/${to}`, saleSchema, { body, method: 'POST' })
      setOpen(undefined)
    }, done)
    await reload()
  }
  const shown = data?.filter((sale) => (only ? sale.id === only : filter === 'all' || isSaleOpen(sale)))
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
          <GiveSheet busy={busy} onClose={() => setOpen(undefined)} onSend={(body) => void send(open.sale, 'hand-over', body)} sale={open.sale} />
        ) : undefined
      }
      title={only ? 'Order' : 'Orders'}
    >
      {!only && <Segment onChange={setFilter} options={[['open', 'Open', data?.filter(isSaleOpen).length], ['all', 'All', data?.length]]} value={filter} />}
      {!shown ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : !shown.length ? <Empty icon={PackageOpen}>Nothing here now.</Empty> : null}
      {shown?.map((sale) => (
        <Box key={sale.id}>
          <Row>
            <Thumb icon={kindIcons[sale.kind]} image="" radius={12} size={44} />
            <Fill>
              <Strong>{sale.name}</Strong>
              <Text size="caption" tone="muted">{sale.customer.name || 'Customer'}, {showDay(dateOf(sale.createdAt), today)}</Text>
            </Fill>
            <Tag label={saleNames[sale.status]} tone={saleTone(sale.status)} />
          </Row>
          {sale.kind === 'product' && sale.lines.length > 1 && sale.lines.map((line) => <Text key={line.name}>{line.quantity} × {line.name}</Text>)}
          {sale.sessions.map((session) => (
            <Text key={`${session.serviceId} ${session.optionId}`} size="caption" tone="muted">{session.name} ({session.option}): {session.left} left, {session.booked} booked, {session.used} used</Text>
          ))}
          <Row>
            <Fill><Text size="caption" tone="muted">#{sale.number}{sale.startsAt ? `, starts ${showDay(dateOf(sale.startsAt), today)}` : ''}{sale.kind === 'plan' && sale.expiresAt ? `, until ${showDay(dateOf(sale.expiresAt), today)}` : ''}</Text></Fill>
            <Strong>{rupees(sale.totalPaise)}</Strong>
          </Row>
          {sale.duePaise > 0 && isSaleOpen(sale) && <Text size="caption" tone="danger">{sale.delivery ? `${rupees(sale.duePaise)} in cash at the door` : `${rupees(sale.duePaise)} to collect when you hand it over`}</Text>}
          {sale.delivery && <Delivery busy={busy} onAsk={() => void send(sale, 'ask-riders', {}, 'Delivery partners were asked again')} onGive={() => setOpen({ name: 'give', sale })} sale={sale} />}
          {sale.reason ? <Text size="caption" tone="muted">{sale.reason}</Text> : null}
          {sale.status === 'placed' && <Button busy={busy} label="Packed and ready" onPress={() => void send(sale, 'ready')} />}
          {sale.status === 'ready' && !sale.delivery && <Button busy={busy} label="Hand it over" onPress={() => (sale.duePaise ? setOpen({ name: 'give', sale }) : void send(sale, 'hand-over'))} />}
          {isSaleOpen(sale) && (
            <Row>
              <Fill>{sale.customer.phone ? <Button icon={Phone} label="Call customer" onPress={() => void Linking.openURL(`tel:+91${sale.customer.phone}`)} tone="soft" /> : null}</Fill>
              {!isOut(sale) && <Fill><Button disabled={busy} label="Cancel" onPress={() => setOpen({ name: 'cancel', sale })} tone="danger" /></Fill>}
            </Row>
          )}
        </Box>
      ))}
    </Page>
  )
}

/** Where a home delivery goes, and who brings it. */
function Delivery({ sale, busy, onAsk, onGive }: { sale: SaleDto; busy: boolean; onAsk: () => void; onGive: () => void }) {
  const { address, distanceKm, rider } = sale.delivery!
  return (
    <>
      <Text size="caption" tone="muted">Home delivery, {distanceKm} km: {[address.line, address.landmark, address.city].filter(Boolean).join(', ')}</Text>
      {sale.status === 'placed' && <Text size="caption" tone="muted">Delivery partners are asked once it is packed.</Text>}
      {rider ? (
        <Row>
          <Thumb icon={Bike} image="" radius={12} size={40} />
          <Fill>
            <Strong>{rider.name || 'Delivery partner'}</Strong>
            <Text size="caption" tone="muted">{sale.status === 'ready' ? 'Is coming to you' : sale.status === 'reached_pickup' ? `Give them order #${sale.number}` : 'Has your order'}{rider.vehicleNumber ? `, ${rider.vehicleNumber}` : ''}</Text>
          </Fill>
          {isSaleOpen(sale) && <Link label="Call" onPress={() => void Linking.openURL(`tel:+91${rider.phone}`)} />}
        </Row>
      ) : sale.status === 'ready' && (
        <>
          <Text>Looking for a delivery partner near you.</Text>
          <Row>
            <Fill><Button disabled={busy} label="Ask again" onPress={onAsk} tone="soft" /></Fill>
            <Fill><Button disabled={busy} label="I deliver it" onPress={onGive} tone="soft" /></Fill>
          </Row>
        </>
      )}
    </>
  )
}

/** The last step at the counter, or at the door when the salon brings it itself. */
function GiveSheet({ sale, busy, onClose, onSend }: { sale: SaleDto; busy: boolean; onClose: () => void; onSend: (body: { paidBy: string | null; otp?: string }) => void }) {
  const [paidBy, setPaidBy] = useState<(typeof ways)[number][0]>()
  const [otp, setOtp] = useState('')
  const isHome = sale.delivery !== null
  const isMissing = (sale.duePaise > 0 && !paidBy) || (isHome && otp.length !== 4)
  return (
    <Sheet onClose={onClose} title={sale.duePaise ? `Collect ${rupees(sale.duePaise)}` : 'Hand it over'}>
      {isHome && <Text tone="muted">Fill this in at the door. The customer sees the code in their order.</Text>}
      {isHome && <Input keyboardType="number-pad" label="4-digit code of the customer" maxLength={4} onChangeText={setOtp} value={otp} />}
      {sale.duePaise > 0 && <Choices label="How did the customer pay?" onPress={setPaidBy} options={ways} value={paidBy} />}
      <Button busy={busy} disabled={isMissing} label={sale.duePaise ? 'Paid and handed over' : 'Handed over'} onPress={() => onSend({ paidBy: paidBy ?? null, ...(isHome ? { otp } : {}) })} />
    </Sheet>
  )
}
