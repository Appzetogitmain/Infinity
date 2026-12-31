import { useCallback, useState } from 'react'
import { b2bPurchaseSchema, b2bPurchaseStateNames, b2bTransferSchema } from '@shared/contracts/b2b'
import type { B2bPurchase, B2bPurchaseState } from '@shared/contracts/b2b'
import { api } from '../../api'
import { Box, Button, Card, Failed, Fill, Input, Loading, Page, Row, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { needsMe, rupees, showTime } from './model'
import { Items, Line, ReasonSheet, path, showAddress, useAct, useBack } from './parts'

function stateOf(purchase: B2bPurchase) {
  const { status, duePaise, transferStatus } = purchase
  if (status === 'delivered') return ['In your stock', 'success'] as const
  if (status === 'rejected' || status === 'cancelled' || status === 'problem') return [b2bPurchaseStateNames[status], 'danger'] as const
  if (transferStatus === 'submitted') return ['Checking your payment', 'info'] as const
  if (duePaise) return [status === 'accepted' ? 'Pay the advance' : 'Pay the rest', 'warning'] as const
  return status === 'arrived' ? (['Please confirm', 'warning'] as const) : ([b2bPurchaseStateNames[status], 'info'] as const)
}

export function PurchaseCard({ purchase, onPress }: { purchase: B2bPurchase; onPress: () => void }) {
  const [label, tone] = stateOf(purchase)
  return (
    <Box alert={needsMe(purchase)} onPress={onPress}>
      <Row>
        <Fill><Strong>{purchase.number}</Strong></Fill>
        <Tag label={label} tone={tone} />
      </Row>
      <Text>{purchase.bill.lines.map((line) => `${line.name} (${line.quantity} ${line.unit})`).join(', ')}</Text>
      <Row>
        <Fill><Text tone="muted">{showTime(purchase.createdAt)}</Text></Fill>
        <Strong>{rupees(purchase.bill.totalPaise)}</Strong>
      </Row>
    </Box>
  )
}

/** One purchase from Infinity: its steps, what is due, and confirming that it arrived. */
export function PurchasePage({ id, balancePaise, onBack, onChanged }: { id: string; balancePaise: number; onBack: () => void; onChanged: () => void }) {
  const { data: purchase, error, reload } = useLoad(useCallback(() => api(`${path}/purchases/${id}`, b2bPurchaseSchema), [id]), 30_000)
  const [over, setOver] = useState<'cancel' | 'problem'>()
  const { act, busy } = useAct()
  const close = useCallback(() => setOver(undefined), [])
  useBack(onBack)
  if (!purchase) return <Page onBack={onBack} title="Purchase">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>

  const post = async (step: string, done: string, body?: object) => {
    const worked = await act(() => api(`${path}/purchases/${id}/${step}`, b2bPurchaseSchema, { method: 'POST', ...(body ? { body } : {}) }), done)
    await reload()
    onChanged()
    if (worked) close()
  }
  const [label, tone] = stateOf(purchase)
  const isHere = purchase.status === 'arrived' || purchase.status === 'problem'
  const canCancel = (purchase.status === 'placed' || purchase.status === 'accepted') && !purchase.paidPaise && purchase.transferStatus !== 'submitted'
  return (
    <Page
      bar={isHere && !purchase.duePaise ? <Button busy={busy} label="I received the goods" onPress={() => void post('received', 'Added to your stock. Set your price next.')} /> : undefined}
      onBack={onBack}
      onRefresh={reload}
      overlay={
        over === 'cancel' ? <ReasonSheet busy={busy} label="Reason" onClose={close} onSend={(body) => void post('cancel', 'Cancelled.', body)} send="Cancel purchase" title="Cancel this purchase?" />
        : over === 'problem' ? <ReasonSheet busy={busy} label="What is wrong?" onClose={close} onSend={(body) => void post('problem', 'Infinity was told.', body)} send="Not received" title="Did the goods not arrive?" />
        : undefined
      }
      title={purchase.number}
    >
      <Row>
        <Fill><Text tone="muted">{showTime(purchase.createdAt)}</Text></Fill>
        <Tag label={label} tone={tone} />
      </Row>
      {purchase.cancelReason !== '' && <Text tone="danger">{`${purchase.cancelReason}${purchase.paidPaise ? ` ${rupees(purchase.paidPaise)} is back in your balance.` : ''}`}</Text>}
      {purchase.problem !== '' && <Text tone="danger">{`You told us: ${purchase.problem}. Infinity looks at it.`}</Text>}
      {purchase.duePaise > 0 && <Pay balancePaise={balancePaise} busy={busy} onPay={() => void post('pay', 'Paid.')} onTransfer={(body) => void post('transfer', 'We check it and tell you.', body)} purchase={purchase} />}
      {isHere && purchase.duePaise > 0 && <Text tone="muted">After the payment you confirm the goods, and they are added to your stock.</Text>}
      <Items bill={purchase.bill} />
      <Card title="Payment">
        <Line label="Advance" value={purchase.advancePaise ? rupees(purchase.advancePaise) : 'None'} />
        <Line label="Paid" value={rupees(purchase.paidPaise)} />
        <Line label="Total" value={rupees(purchase.bill.totalPaise)} />
      </Card>
      <Card title="Tracking">
        {purchase.history.map((step) => <Line key={step.status + step.at} label={b2bPurchaseStateNames[step.status as B2bPurchaseState] ?? step.status} value={showTime(step.at)} />)}
        {purchase.transport !== '' && <Line label="Sent with" value={[purchase.transport, purchase.trackingNumber].filter(Boolean).join(' · ')} />}
        <Text tone="muted">{showAddress(purchase.deliverTo)}</Text>
      </Card>
      {purchase.status === 'arrived' && <Button label="I did not receive it" onPress={() => setOver('problem')} tone="danger" />}
      {canCancel && <Button label="Cancel purchase" onPress={() => setOver('cancel')} tone="danger" />}
    </Page>
  )
}

function Pay({ purchase, balancePaise, busy, onPay, onTransfer }: { purchase: B2bPurchase; balancePaise: number; busy: boolean; onPay: () => void; onTransfer: (body: object) => void }) {
  const [reference, setReference] = useState('')
  const checked = b2bTransferSchema.safeParse({ reference })
  if (purchase.transferStatus === 'submitted') {
    return <Card title="We are checking your bank transfer"><Text>{`Reference ${purchase.transferReference}. It goes on as soon as the money has arrived.`}</Text></Card>
  }
  return (
    <Card title={`Pay ${rupees(purchase.duePaise)}`}>
      {purchase.transferStatus === 'rejected' && <Text tone="danger">{`We did not find the transfer ${purchase.transferReference}. Please check the reference number.`}</Text>}
      {balancePaise >= purchase.duePaise && <Button busy={busy} label={`Pay from my balance (${rupees(balancePaise)})`} onPress={onPay} />}
      {purchase.bankDetails !== '' ? (
        <>
          <Text tone="muted">{`Send exactly ${rupees(purchase.duePaise)} to this account and write ${purchase.number} in the remarks.`}</Text>
          <Strong>{purchase.bankDetails}</Strong>
          <Input autoCapitalize="characters" label="UTR or reference number" maxLength={60} onChangeText={setReference} value={reference} />
          <Button busy={busy} disabled={!checked.success} label="I have sent the money" onPress={() => checked.success && onTransfer(checked.data)} tone="soft" />
        </>
      ) : (
        <Text tone="muted">The bank account of Infinity is not set yet. Please contact support to pay by bank transfer.</Text>
      )}
    </Card>
  )
}
