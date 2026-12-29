import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Linking } from 'react-native'
import { failReasons, laundryTaskSchema } from '@shared/contracts/laundry/driver'
import type { LaundryTaskDto } from '@shared/contracts/laundry/driver'
import { Bike } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { inForm, newUuid, rupees, toPaise, windowText } from './model'
import { Count, useAct, useBack, useToday } from './parts'
import type { Shop } from './parts'

const listSchema = z.array(laundryTaskSchema)
const reasonNames: Record<(typeof failReasons)[number], string> = {
  cash_refused: 'Would not pay in cash', customer_absent: 'Nobody was there', other: 'Something else', package_damaged: 'The bag is damaged', shop_closed: 'The shop is closed', too_heavy: 'Too heavy or too many', vehicle: 'My vehicle broke down', wrong_address: 'The address is wrong',
}
const place = ({ line, landmark, city }: LaundryTaskDto['address']) => [line, landmark, city].filter(Boolean).join(', ')

/** What a rider of the shop has to collect and to bring. */
export function JourneysPage({ shop, tabs, onBack }: { shop: Shop; tabs?: ReactNode; onBack?: () => void }) {
  const load = useCallback(async () => {
    const [live, latest] = await Promise.all([api(`${shop.path}/journeys?group=live`, listSchema), api(`${shop.path}/journeys?limit=30`, listSchema)])
    return { done: latest.filter(({ status }) => status === 'done' || status === 'failed'), live }
  }, [shop.path])
  const { data, error, reload } = useLoad(load, 15_000, `laundry:journeys:${shop.id}`)
  const [openId, setOpenId] = useState<string>()
  const today = useToday()
  const task = [...(data?.live ?? []), ...(data?.done ?? [])].find(({ id }) => id === openId)
  useBack(openId ? undefined : onBack)
  if (task) return <TaskPage key={task.id} onBack={() => setOpenId(undefined)} reload={reload} shop={shop} task={task} />
  const row = (one: LaundryTaskDto) => (
    <Box key={one.id} onPress={() => setOpenId(one.id)}>
      <Row><Fill><Strong>{`${one.leg === 'pickup' ? 'Collect' : 'Bring back'} #${one.number}`}</Strong><Text size="caption" tone="muted">{`${one.customer.name} · ${place(one.address)}`}</Text></Fill><Tag label={one.status === 'done' ? 'Done' : one.status === 'failed' ? 'Failed' : one.status === 'carrying' ? 'You have the bags' : `${one.bags} bags`} tone={one.status === 'done' ? 'success' : one.status === 'failed' ? 'danger' : 'info'} /></Row>
      <Text size="caption">{windowText(one.windowAt, today)}</Text>
    </Box>
  )
  return (
    <Page {...(onBack ? { onBack } : {})} onRefresh={reload} tabs={tabs} title="Journeys">
      {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />) : (
        <>
          {data.live.length ? data.live.map(row) : <Empty icon={Bike}>No journey is given to you right now.</Empty>}
          {data.done.length > 0 && <Heading>Done before</Heading>}
          {data.done.map(row)}
        </>
      )}
    </Page>
  )
}

function TaskPage({ shop, task, reload, onBack }: { shop: Shop; task: LaundryTaskDto; reload: () => Promise<void>; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const today = useToday()
  const [operation, setOperation] = useState(newUuid)
  const [bags, setBags] = useState(Math.max(1, task.bags))
  const [labels, setLabels] = useState('')
  const [code, setCode] = useState('')
  const [cash, setCash] = useState(inForm(task.cashPaise))
  const [reason, setReason] = useState<(typeof failReasons)[number]>()
  const [note, setNote] = useState('')
  const [isFailing, setFailing] = useState(false)
  const send = (path: string, body: object) => act(async () => {
    await api(`${shop.path}/journeys/${task.id}${path}`, z.unknown(), { body, method: 'POST' })
    setOperation(newUuid())
    setCode('')
    await reload()
  })
  const isPickup = task.leg === 'pickup'
  const usual = Array.from({ length: bags }, (_, i) => `B${String(i + 1).padStart(2, '0')}`)
  const own = labels.split(/[,\s]+/).map((one) => one.trim().toUpperCase()).filter(Boolean)
  const bagCodes = own.length ? own : usual
  const isAtCustomer = isPickup ? task.status === 'arrived' : task.status === 'carrying'
  const toCustomer = isPickup ? task.status !== 'carrying' : task.status === 'carrying'
  const target = toCustomer ? task.address.location : task.shop.location
  const isLive = ['assigned', 'arrived', 'carrying'].includes(task.status)
  const codeInput = <Input keyboardType="number-pad" label={isPickup ? 'Pickup code of the customer' : 'Delivery code of the customer'} maxLength={4} onChangeText={(text) => setCode(text.replace(/\D/g, ''))} value={code} />

  return (
    <Page onBack={onBack} title={`${isPickup ? 'Collect' : 'Bring back'} #${task.number}`}>
      <Card title={task.customer.name}>
        <Text>{place(task.address)}</Text><Text size="caption" tone="muted">{windowText(task.windowAt, today)}</Text>
        {task.note !== '' && <Text>{task.note}</Text>}{task.rack !== '' && !isPickup && <Text>{`Rack ${task.rack}`}</Text>}
        {isLive && <Row><Link label="Show the way" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${target.latitude},${target.longitude}`)} />{task.customer.phone && <Link label="Call the customer" onPress={() => void Linking.openURL(`tel:+91${task.customer.phone}`)} />}</Row>}
      </Card>
      {task.failReason !== '' && <Box alert><Strong>It did not work out</Strong><Text>{task.failReason}</Text>{task.status === 'carrying' && <Text tone="danger">You still have the bags. Bring them to the shop: they are yours until each one is scanned.</Text>}</Box>}
      {task.status === 'assigned' && <Button busy={busy} label={isPickup ? 'I am at the customer' : 'I am at the shop'} onPress={() => void send('/move', { to: 'arrived' })} />}
      {isAtCustomer && isPickup && (
        <Card title="Count the bags together">
          <Count label="Bags" max={30} min={1} onChange={setBags} value={bags} />
          <Input autoCapitalize="characters" label={`Labels. Leave it empty for ${usual.join(', ')}`} maxLength={200} onChangeText={setLabels} value={labels} />
          <Text size="caption" tone="muted">Do not open closed bags and do not name a price. The shop counts and weighs.</Text>{codeInput}
          <Button busy={busy} disabled={code.length !== 4} label={`I have ${bagCodes.length} ${bagCodes.length === 1 ? 'bag' : 'bags'}`} onPress={() => void send('/move', { bagCodes, code, operation, to: 'carrying' })} />
        </Card>
      )}
      {isPickup && task.status === 'carrying' && <Box><Strong>Bring them to the shop</Strong><Text tone="muted">{`Bags ${task.bagCodes.join(', ')}. The counter scans each one, then this journey is done.`}</Text></Box>}
      {!isPickup && task.status === 'arrived' && <Box><Strong>Take the bags at the counter</Strong><Text tone="muted">{`The shop scans ${task.bagCodes.join(', ')} out to you. Then you can go.`}</Text></Box>}
      {isAtCustomer && !isPickup && task.failReason === '' && (
        <Card title="Give the bags to the customer">
          <Text>{`${task.bagCodes.length} bags: ${task.bagCodes.join(', ')}`}</Text>
          {task.cashPaise > 0 && <><Text tone="danger">{`Take ${rupees(task.cashPaise)} in cash.`}</Text><Input keyboardType="decimal-pad" label="Cash that you took (₹)" maxLength={9} onChangeText={setCash} value={cash} /></>}{codeInput}
          <Button busy={busy} disabled={code.length !== 4 || toPaise(cash || '0') === undefined} label="The customer has them" onPress={() => void send('/move', { cashPaise: task.cashPaise ? (toPaise(cash || '0') ?? 0) : 0, code, operation, to: 'done' })} />
        </Card>
      )}
      {isLive && task.failReason === '' && !(isPickup && task.status === 'carrying') && (isFailing ? (
        <Card action="Close" onAction={() => setFailing(false)} title="What happened?">
          <Choices label="Reason" onPress={setReason} options={failReasons.map((id) => [id, reasonNames[id]] as const)} value={reason} /><Input label="Note (optional)" maxLength={300} onChangeText={setNote} value={note} />
          <Button busy={busy} disabled={!reason} label="It did not work out" onPress={() => void send('/fail', { note, reason }).then((worked) => worked && setFailing(false))} tone="danger" />
        </Card>
      ) : <Link danger label="It does not work out" onPress={() => setFailing(true)} />)}
      {(task.status === 'assigned' || task.status === 'arrived') && <Link label="Give the journey back to the shop" onPress={() => void send('/release', { reason: 'Given back by the rider' }).then((worked) => worked && onBack())} />}
    </Page>
  )
}
