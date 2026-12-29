import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { hsEarningsSchema, hsMeSchema, hsWithdrawSchema } from '@shared/contracts/home-services'
import type { HsMe } from '@shared/contracts/home-services'
import { Wallet } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Input, Loading, Page, Row, Sheet, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { rupees } from './model'
import { path, useAct, useBack } from './parts'

const fetchEarnings = () => api(`${path}/earnings`, hsEarningsSchema)
const showDay = (time: string) => new Date(time).toDateString().slice(4, 10)
const answers = { asked: ['Waiting', 'warning'], paid: ['Paid', 'success'], refused: ['Refused', 'danger'] } as const

/** The balance, what came in and went out, and asking for the money. */
export function Earnings({ tabs, onChanged }: { tabs: ReactNode; onChanged: () => void }) {
  const { data, error, reload, change } = useLoad(fetchEarnings, 60_000, 'home-services-earnings')
  const [isAsking, setAsking] = useState(false)
  const close = useCallback(() => setAsking(false), [])
  const { act, busy } = useAct()
  if (!data) return <Page tabs={tabs} title="Earnings">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const ask = (amountPaise: number, payTo: string) =>
    void act(async () => {
      const next = await api(`${path}/withdraw`, hsEarningsSchema, { body: { amountPaise, payTo }, method: 'POST' })
      change(() => next)
      close()
      onChanged()
    }, 'Asked. We will pay you soon.')
  return (
    <Page flush onRefresh={reload} overlay={isAsking ? <WithdrawSheet balancePaise={data.balancePaise} busy={busy} onClose={close} onSend={ask} /> : undefined} tabs={tabs} title="Earnings">
      <Box>
        <Text tone="muted">Your balance</Text>
        <Text size="title">{rupees(data.balancePaise)}</Text>
        {data.balancePaise < 0 && <Text tone="muted">You took cash from customers. This is our share of it. Your next online jobs pay it off.</Text>}
        {data.askedPaise > 0 && <Text tone="muted">{`${rupees(data.askedPaise)} is on its way to you.`}</Text>}
        <Button disabled={data.balancePaise < 10_000} label="Withdraw" onPress={() => setAsking(true)} />
        {data.balancePaise < 10_000 && <Text tone="muted">You can withdraw from ₹100.</Text>}
      </Box>
      {data.withdrawals.length > 0 && (
        <Card title="Withdrawals">
          {data.withdrawals.map((w) => {
            const [label, tone] = answers[w.status as keyof typeof answers] ?? answers.asked
            return (
              <Row key={w.id}>
                <Fill>
                  <Strong>{rupees(w.amountPaise)}</Strong>
                  <Text tone="muted">{[showDay(w.createdAt), w.note].filter(Boolean).join(' · ')}</Text>
                </Fill>
                <Tag label={label} tone={tone} />
              </Row>
            )
          })}
        </Card>
      )}
      {data.entries.length ? (
        <Card title="Jobs and payments">
          {data.entries.map((entry) => (
            <Row key={entry.id}>
              <Fill>
                <Text>{entry.title}</Text>
                <Text tone="muted">{showDay(entry.createdAt)}</Text>
              </Fill>
              <Strong>{`${entry.amountPaise > 0 ? '+' : '−'}${rupees(Math.abs(entry.amountPaise))}`}</Strong>
            </Row>
          ))}
        </Card>
      ) : (
        <Empty icon={Wallet}>What you earn shows here after your first job.</Empty>
      )}
    </Page>
  )
}

function WithdrawSheet({ balancePaise, busy, onClose, onSend }: { balancePaise: number; busy: boolean; onClose: () => void; onSend: (amountPaise: number, payTo: string) => void }) {
  const [amount, setAmount] = useState(String(Math.floor(balancePaise / 100)))
  const [payTo, setPayTo] = useState('')
  const request = hsWithdrawSchema.safeParse({ amountPaise: Math.round(Number(amount) * 100), payTo })
  const isTooMuch = request.success && request.data.amountPaise > balancePaise
  return (
    <Sheet onClose={onClose} title="Withdraw">
      <Input error={isTooMuch ? `You have ${rupees(balancePaise)}.` : undefined} keyboardType="decimal-pad" label="Amount (₹)" onChangeText={setAmount} value={amount} />
      <Input autoCapitalize="none" label="UPI id, or bank account and IFSC" maxLength={300} onChangeText={setPayTo} value={payTo} />
      <Button busy={busy} disabled={!request.success || isTooMuch} label="Ask for the money" onPress={() => request.success && onSend(request.data.amountPaise, request.data.payTo)} />
    </Sheet>
  )
}

/** Name, city and the kinds of work. */
export function ProfilePage({ me, onBack, onSaved }: { me: HsMe; onBack: () => void; onSaved: (me: HsMe) => void }) {
  const [name, setName] = useState(me.name)
  const [city, setCity] = useState(me.city)
  const [categoryIds, setCategoryIds] = useState(me.categoryIds)
  const { act, busy } = useAct()
  useBack(onBack)
  const save = () =>
    void act(async () => {
      onSaved(await api(`${path}/me`, hsMeSchema, { body: { categoryIds, city: city.trim(), name: name.trim() }, method: 'PATCH' }))
      onBack()
    }, 'Saved.')
  const toggle = (id: string) => setCategoryIds(categoryIds.includes(id) ? categoryIds.filter((one) => one !== id) : [...categoryIds, id])
  return (
    <Page bar={<Button busy={busy} disabled={name.trim().length < 2} label="Save" onPress={save} />} onBack={onBack} title="My work">
      <Input label="Name customers see" maxLength={80} onChangeText={setName} value={name} />
      <Input label="City you work in" maxLength={80} onChangeText={setCity} value={city} />
      <Text tone="muted">You get jobs in this city only. Leave it empty for every city.</Text>
      <Choices label="Work you do" onPress={toggle} options={me.categories.map((c) => [c.id, c.name] as const)} value={categoryIds} />
      <Text tone="muted">{categoryIds.length ? 'You get only this work.' : 'Nothing is chosen, so you get all kinds of work.'}</Text>
    </Page>
  )
}
