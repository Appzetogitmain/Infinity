import { useCallback, useState } from 'react'
import { askWithdrawalSchema, ownerMoneySchema } from '@shared/contracts/healthcare/admin'
import type { HealthWithdrawalDto, HealthWithdrawalState } from '@shared/contracts/healthcare/admin'
import { Banknote, HandCoins } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Sheet, Strong, Tag, Text, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { dateOf, rupees, showDay, toPaise } from './model'
import { problemsIn, useAct, useBack } from './parts'

const path = '/healthcare/partner/withdrawals'
const load = () => api(path, ownerMoneySchema)
const states: Record<HealthWithdrawalState, readonly [string, 'info' | 'warning' | 'success' | 'danger' | 'neutral']> = {
  approved: ['Approved, payment on its way', 'info'],
  cancelled: ['Cancelled', 'neutral'],
  paid: ['Paid', 'success'],
  rejected: ['Rejected', 'danger'],
  requested: ['Waiting for approval', 'warning'],
}
const isWaiting = ({ status }: HealthWithdrawalDto) => status === 'requested' || status === 'approved'

/** The balance of the owner, asking for it, and every request so far. The platform pays outside the app and marks it here. */
export function WithdrawPage({ onBack }: { onBack: () => void }) {
  const today = dateOf(useNow(60_000))
  const { data, error, reload } = useLoad(load, 60_000)
  const { act, busy } = useAct()
  const [isAsking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])
  useBack(isAsking ? close : onBack)
  const waiting = data?.requests.find(isWaiting)

  const cancel = async (id: string) => {
    await act(() => api(`${path}/${id}/cancel`, ownerMoneySchema, { method: 'POST' }), 'Your request was cancelled.')
    await reload()
  }

  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={isAsking && data ? <AskSheet balancePaise={data.balancePaise} minPaise={data.minPaise} onClose={close} onSent={reload} /> : undefined}
      title="Withdraw"
    >
      {!data ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : (
        <>
          <Card title="Your balance">
            <Text size="title">{rupees(data.balancePaise)}</Text>
            {waiting ? (
              <Text tone="muted">Your request for {rupees(waiting.amountPaise)} is still waiting. You can ask again when it is paid or closed.</Text>
            ) : data.balancePaise >= data.minPaise ? (
              <Button icon={HandCoins} label="Ask for a payout" onPress={() => setAsking(true)} />
            ) : (
              <Text tone="muted">{data.balancePaise < 0 ? 'You owe commission for fees that were paid at the clinic.' : `You can ask from ${rupees(data.minPaise)}.`}</Text>
            )}
            <Text size="caption" tone="muted">For all your clinics together. We pay by bank transfer or UPI after a request is approved.</Text>
          </Card>
          <Heading>Your requests</Heading>
          {!data.requests.length && <Empty icon={Banknote}>No requests yet.</Empty>}
          {data.requests.map((request) => {
            const [label, tone] = states[request.status]
            return (
              <Box key={request.id}>
                <Row><Fill><Strong>{rupees(request.amountPaise)}</Strong></Fill><Tag label={label} tone={tone} /></Row>
                <Text size="caption" tone="muted">Asked {showDay(dateOf(request.createdAt), today)}</Text>
                {request.reason ? <Text>{request.reason}</Text> : null}
                {request.reference ? <Text>Reference: {request.reference}</Text> : null}
                {request.status === 'requested' && <Link disabled={busy} label="Cancel this request" onPress={() => void cancel(request.id)} />}
              </Box>
            )
          })}
        </>
      )}
    </Page>
  )
}

function AskSheet({ balancePaise, minPaise, onClose, onSent }: { balancePaise: number; minPaise: number; onClose: () => void; onSent: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const [amount, setAmount] = useState(String(balancePaise / 100))
  const [type, setType] = useState<'upi' | 'bank'>('upi')
  const [upiId, setUpi] = useState('')
  const [name, setName] = useState('')
  const [accountNumber, setNumber] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [problems, setProblems] = useState<Record<string, string>>({})

  const send = async () => {
    const parsed = askWithdrawalSchema.safeParse({ amountPaise: toPaise(amount), payTo: type === 'upi' ? { type, upiId } : { accountNumber, ifsc, name, type } })
    const found = parsed.success ? {} : problemsIn(parsed.error)
    if (parsed.success && parsed.data.amountPaise < minPaise) found.amountPaise = `The least is ${rupees(minPaise)}.`
    if (parsed.success && parsed.data.amountPaise > balancePaise) found.amountPaise = 'This is more than your balance.'
    setProblems(found)
    if (!parsed.success || Object.keys(found).length) return
    const worked = await act(() => api(path, ownerMoneySchema, { body: parsed.data, method: 'POST' }), 'Your request was sent.')
    if (worked) onClose()
    await onSent()
  }

  return (
    <Sheet onClose={onClose} title="Ask for a payout">
      <Input error={problems.amountPaise} keyboardType="decimal-pad" label={`Amount in ₹, at most ${rupees(balancePaise)}`} onChangeText={setAmount} value={amount} />
      <Choices label="Pay to" onPress={setType} options={[['upi', 'UPI'], ['bank', 'Bank account']] as const} value={type} />
      {type === 'upi' ? (
        <Input autoCapitalize="none" error={problems['payTo.upiId']} label="UPI ID" onChangeText={setUpi} value={upiId} />
      ) : (
        <>
          <Input error={problems['payTo.name']} label="Name on the account" onChangeText={setName} value={name} />
          <Input error={problems['payTo.accountNumber']} keyboardType="number-pad" label="Account number" maxLength={18} onChangeText={setNumber} value={accountNumber} />
          <Input autoCapitalize="characters" error={problems['payTo.ifsc']} label="IFSC code" maxLength={11} onChangeText={setIfsc} value={ifsc} />
        </>
      )}
      <Button busy={busy} label="Send the request" onPress={() => void send()} />
    </Sheet>
  )
}
