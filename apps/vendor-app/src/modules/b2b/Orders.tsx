import { useCallback, useState } from 'react'
import { b2bDispatchSchema, b2bReasonSchema, b2bSupplierOrderSchema, isSameState } from '@shared/contracts/b2b'
import type { B2bSupplierOrder } from '@shared/contracts/b2b'
import { api } from '../../api'
import { Button, Card, Failed, Fill, Input, Loading, Page, Row, Sheet, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { count, rupees, showDay, showTime, toneOf } from './model'
import { Line, path, showAddress, statusName, useAct, useBack } from './parts'

type Over = 'dispatch' | 'refuse'

export function OrderPage({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const { data: order, error, reload } = useLoad(useCallback(() => api(`${path}/orders/${id}`, b2bSupplierOrderSchema), [id]), 30_000)
  const [over, setOver] = useState<Over>()
  const { act, busy } = useAct()
  const close = useCallback(() => setOver(undefined), [])
  useBack(onBack)
  if (!order) return <Page onBack={onBack} title="Order">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>

  const post = async (step: string, done: string, body?: object) => {
    const worked = await act(() => api(`${path}/orders/${id}/${step}`, b2bSupplierOrderSchema, { method: 'POST', ...(body ? { body } : {}) }), done)
    // Also after a refusal of the server: the buyer may have changed the order.
    await reload()
    onChanged()
    if (worked) close()
  }
  const canRefuse = order.status === 'placed' || order.status === 'accepted' || order.status === 'paid'
  const bar =
    order.status === 'placed' ? <Button busy={busy} label="Accept order" onPress={() => void post('accept', 'Accepted. The buyer pays now.')} />
    : order.status === 'paid' ? <Button label="Dispatch" onPress={() => setOver('dispatch')} />
    : undefined
  return (
    <Page
      bar={bar}
      onBack={onBack}
      onRefresh={reload}
      overlay={over === 'dispatch' ? <DispatchSheet busy={busy} onClose={close} onSend={(body) => void post('dispatch', 'Dispatched. The invoice is ready.', body)} /> : over === 'refuse' ? <ReasonSheet busy={busy} isPaid={order.isPaid} onClose={close} onSend={(body) => void post('refuse', 'The buyer was told.', body)} /> : undefined}
      title={order.number}
    >
      <Row>
        <Fill><Text tone="muted">{showTime(order.createdAt)}</Text></Fill>
        <Tag label={statusName(order.status)} tone={toneOf(order.status)} />
      </Row>
      {order.status === 'accepted' && <Text>{order.transferStatus === 'submitted' ? 'The buyer sent a bank transfer. We are checking it.' : 'Do not send the goods yet: the buyer has not paid.'}</Text>}
      {order.status === 'dispatched' && <Text>You get the money when the buyer confirms that the goods arrived.</Text>}
      {order.cancelReason !== '' && <Text tone="danger">{order.cancelReason}</Text>}
      <Items order={order} />
      <Card title="Your money">
        <Line label="Total of the buyer" value={rupees(order.bill.totalPaise)} />
        <Line label="Commission of Infinity" value={rupees(-order.commissionPaise)} />
        <Line label="You get" value={rupees(order.earnPaise)} />
        <Text size="caption" tone="muted">This includes the GST, which you pay to the government.</Text>
      </Card>
      <Card title="Buyer">
        <Strong>{order.buyer.name}</Strong>
        <Line label="GST number" value={order.buyer.gstin} />
        <Line label="Phone" value={order.buyer.phone} />
        <Text tone="muted">Deliver to</Text>
        <Text>{showAddress(order.deliverTo)}</Text>
        {order.poReference !== '' && <Line label="PO number of the buyer" value={order.poReference} />}
        {order.note !== '' && <Text>{order.note}</Text>}
      </Card>
      {order.invoiceNumber !== '' && <Invoice order={order} />}
      {order.rating !== null && <Card title="Rating"><Text>{`${order.rating} of 5. ${order.review}`}</Text></Card>}
      {canRefuse && <Button label={order.status === 'placed' ? 'Refuse order' : 'I cannot deliver this'} onPress={() => setOver('refuse')} tone="danger" />}
    </Page>
  )
}

const Items = ({ order: { bill } }: { order: B2bSupplierOrder }) => (
  <Card title="Goods">
    {bill.lines.map((line) => (
      <Row key={line.productId ?? line.name}>
        <Fill>
          <Strong>{line.name}</Strong>
          <Text tone="muted">{`${count(line.quantity)} ${line.unit} x ${rupees(line.pricePaise)} · GST ${line.gstPercent}%`}</Text>
        </Fill>
        <Strong>{rupees(line.amountPaise)}</Strong>
      </Row>
    ))}
    {bill.freightPaise > 0 && <Line label="Freight" value={rupees(bill.freightPaise)} />}
    <Line label="GST" value={rupees(bill.gstPaise)} />
    <Line label="Total" value={rupees(bill.totalPaise)} />
  </Card>
)

function Invoice({ order }: { order: B2bSupplierOrder }) {
  const half = Math.floor(order.bill.gstPaise / 2)
  return (
    <Card title="GST invoice">
      <Line label="Number" value={order.invoiceNumber} />
      {order.invoiceDate && <Line label="Date" value={showDay(order.invoiceDate)} />}
      <Line label="Sold by" value={order.supplier.gstin} />
      <Line label="Billed to" value={order.buyer.gstin} />
      <Line label="Taxable amount" value={rupees(order.bill.goodsPaise + order.bill.freightPaise)} />
      {isSameState(order) ? (
        <>
          <Line label="CGST" value={rupees(half)} />
          <Line label="SGST" value={rupees(order.bill.gstPaise - half)} />
        </>
      ) : (
        <Line label="IGST" value={rupees(order.bill.gstPaise)} />
      )}
      <Line label="Sent with" value={[order.transport, order.trackingNumber].filter(Boolean).join(' · ')} />
    </Card>
  )
}

function DispatchSheet({ busy, onClose, onSend }: { busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [transport, setTransport] = useState('')
  const [trackingNumber, setTrackingNumber] = useState('')
  const checked = b2bDispatchSchema.safeParse({ trackingNumber, transport })
  return (
    <Sheet onClose={onClose} title="Dispatch the goods">
      <Input label="Transport company or vehicle" maxLength={80} onChangeText={setTransport} value={transport} />
      <Input autoCapitalize="characters" label="LR or tracking number (optional)" maxLength={60} onChangeText={setTrackingNumber} value={trackingNumber} />
      <Text tone="muted">The GST invoice gets its number and date now. For goods above ₹50,000 make the e-way bill on the government portal.</Text>
      <Button busy={busy} disabled={!checked.success} label="Goods are on the way" onPress={() => checked.success && onSend(checked.data)} />
    </Sheet>
  )
}

function ReasonSheet({ busy, isPaid, onClose, onSend }: { busy: boolean; isPaid: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [reason, setReason] = useState('')
  const checked = b2bReasonSchema.safeParse({ reason })
  return (
    <Sheet onClose={onClose} title="Why can you not deliver?">
      <Input label="Reason, the buyer reads it" maxLength={200} multiline onChangeText={setReason} value={reason} />
      {isPaid && <Text tone="danger">The buyer has paid and gets the money back.</Text>}
      <Button busy={busy} disabled={!checked.success} label="Refuse order" onPress={() => checked.success && onSend(checked.data)} tone="danger" />
    </Sheet>
  )
}
