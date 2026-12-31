import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Wallet } from 'lucide-react-native'
import { b2bEarningsSchema, b2bSupplierInputSchema, b2bSupplierMeSchema, b2bWithdrawSchema } from '@shared/contracts/b2b'
import type { B2bSupplierMe } from '@shared/contracts/b2b'
import { api } from '../../api'
import type { Prefill } from '../../signup/model'
import { Box, Button, Card, Empty, Failed, Fill, Input, Loading, Page, Row, Sheet, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { problemsOf, rupees, showDay, toPaise } from './model'
import { AddressFields, Photos, path, useAct, useBack } from './parts'

const fetchEarnings = () => api(`${path}/earnings`, b2bEarningsSchema)
const answers = { asked: ['Waiting', 'warning'], paid: ['Paid', 'success'], refused: ['Refused', 'danger'] } as const

/** The balance, what came in and went out, and asking for the money. */
export function Earnings({ tabs }: { tabs: ReactNode }) {
  const { data, error, reload, change } = useLoad(fetchEarnings, 60_000, 'b2b-earnings')
  const [isAsking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])
  const { act, busy } = useAct()
  if (!data) return <Page tabs={tabs} title="Earnings">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const ask = (body: object) =>
    void act(async () => {
      const next = await api(`${path}/withdraw`, b2bEarningsSchema, { body, method: 'POST' })
      change(() => next)
      close()
    }, 'Asked. We will pay you soon.')
  const isTooLittle = data.balancePaise < Math.max(1, data.minWithdrawalPaise)
  return (
    <Page flush onRefresh={reload} overlay={isAsking ? <WithdrawSheet balancePaise={data.balancePaise} busy={busy} onClose={close} onSend={ask} /> : undefined} tabs={tabs} title="Earnings">
      <Box>
        <Text tone="muted">Your balance</Text>
        <Text size="title">{rupees(data.balancePaise)}</Text>
        <Text tone="muted">One balance for all your services with Infinity.</Text>
        <Button disabled={isTooLittle} label="Withdraw" onPress={() => setAsking(true)} />
        {isTooLittle && <Text tone="muted">{`You can withdraw from ${rupees(data.minWithdrawalPaise)}.`}</Text>}
      </Box>
      {data.withdrawals.length > 0 && (
        <Card title="Withdrawals">
          {data.withdrawals.map((w) => (
            <Row key={w.id}>
              <Fill><Strong>{rupees(w.amountPaise)}</Strong><Text tone="muted">{[showDay(w.createdAt), w.note].filter(Boolean).join(' · ')}</Text></Fill>
              <Tag label={answers[w.status][0]} tone={answers[w.status][1]} />
            </Row>
          ))}
        </Card>
      )}
      {data.entries.length ? (
        <Card title="Orders and purchases">
          {data.entries.map((entry) => (
            <Row key={entry.id}>
              <Fill><Text>{entry.title}</Text><Text tone="muted">{showDay(entry.createdAt)}</Text></Fill>
              <Strong>{`${entry.amountPaise > 0 ? '+' : ''}${rupees(entry.amountPaise)}`}</Strong>
            </Row>
          ))}
        </Card>
      ) : (
        <Empty icon={Wallet}>What you earn shows here after your first delivery.</Empty>
      )}
    </Page>
  )
}

function WithdrawSheet({ balancePaise, busy, onClose, onSend }: { balancePaise: number; busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [amount, setAmount] = useState(String(balancePaise / 100))
  const [payTo, setPayTo] = useState('')
  const checked = b2bWithdrawSchema.safeParse({ amountPaise: toPaise(amount), payTo })
  const isTooMuch = toPaise(amount) > balancePaise
  return (
    <Sheet onClose={onClose} title="Withdraw">
      <Input error={isTooMuch ? `You have ${rupees(balancePaise)}.` : undefined} keyboardType="decimal-pad" label="Amount (₹)" onChangeText={setAmount} value={amount} />
      <Input autoCapitalize="none" label="UPI id, or bank account and IFSC" maxLength={300} onChangeText={setPayTo} value={payTo} />
      <Button busy={busy} disabled={!checked.success || isTooMuch} label="Ask for the money" onPress={() => checked.success && onSend(checked.data)} />
    </Sheet>
  )
}

/** The company as buyers see it. The first time it comes from the sign-up. */
export function ProfilePage({ me, prefill, onBack, onSaved }: { me: B2bSupplierMe; prefill: Prefill | undefined; onBack: () => void; onSaved: (me: B2bSupplierMe) => void }) {
  const [form, setForm] = useState(() => {
    const gstin = me.gstin || (prefill?.gstNumber ?? '')
    return {
      about: me.about,
      address: me.address ?? { city: prefill?.city ?? '', line: prefill?.addressLine ?? '', pincode: prefill?.pincode ?? '', stateCode: gstin.slice(0, 2) },
      gstin,
      logo: me.logo,
      name: me.name,
    }
  })
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { act, busy } = useAct()
  useBack(onBack)
  const change = (patch: Partial<typeof form>) => setForm((now) => ({ ...now, ...patch }))
  const save = async () => {
    const checked = b2bSupplierInputSchema.safeParse(form)
    setProblems(checked.success ? {} : problemsOf(checked.error.issues))
    if (!checked.success) return
    const worked = await act(async () => onSaved(await api(`${path}/me`, b2bSupplierMeSchema, { body: checked.data, method: 'PUT' })), 'Saved.')
    if (worked) onBack()
  }
  return (
    <Page bar={<Button busy={busy} label="Save" onPress={() => void save()} />} onBack={onBack} title="Company profile">
      <Input error={problems.name} label="Company name" maxLength={120} onChangeText={(name) => change({ name })} value={form.name} />
      <Input autoCapitalize="characters" editable={!me.gstin} error={problems.gstin} label="GST number" maxLength={15} onChangeText={(gstin) => change({ gstin })} value={form.gstin} />
      {me.gstin !== '' && <Text size="caption" tone="muted">Your GST number is on your invoices. Ask support to change it.</Text>}
      <Input error={problems.about} label="About your company" maxLength={1000} multiline onChangeText={(about) => change({ about })} value={form.about} />
      <Photos label="Logo" list={form.logo ? [form.logo] : []} max={1} onChange={([logo = '']) => change({ logo })} />
      <AddressFields errors={problems} onChange={(address) => change({ address })} value={form.address} />
    </Page>
  )
}
