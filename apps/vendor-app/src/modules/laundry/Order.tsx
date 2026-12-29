import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Linking, Share } from 'react-native'
import { preferenceNames, problemNames, quantityText, services, stageNames, stagesOf } from '@shared/contracts/laundry'
import type { Window } from '@shared/contracts/laundry'
import { partnerOrderSchema } from '@shared/contracts/laundry/partner'
import type { PartnerOrder } from '@shared/contracts/laundry/partner'
import { Phone } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Card, Choices, Failed, Fill, Input, Link, Loading, Page, RoundButton, Row, Sheet, Strong, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { InspectPage } from './Inspect'
import { actionsFor, inForm, laterStages, newUuid, rupees, shopStateNames, timeText, toPaise, toneOf, waitingFor, windowText } from './model'
import type { Action } from './model'
import { PackPage } from './Pack'
import { BagCheck, Count, Line, PhotoLine, Pictures, StaffChoice, WindowChoice, changeOrder, useAct, useBack, useToday } from './parts'
import type { Shop } from './parts'

const actionNames: Record<Action, string> = {
  accept: 'Accept the order', arrive: 'I am at the customer', 'finish-visit': 'The work is done', 'give-rider': 'Give it to someone', 'hand-out': 'Scan the bags out', inspect: 'Weigh and inspect', money: 'Take money', pack: 'Pack the bags', receive: 'Take it in at the counter', release: 'Hand it over at the counter',
  'scan-in': 'Scan the bags in', send: 'Plan the way back', start: 'Start the work', 'start-visit': 'Enter the start code',
}
type SheetName = Exclude<Action, 'accept' | 'inspect' | 'pack' | 'start' | 'arrive'> | 'decline' | 'give-back' | 'due' | 'assign' | 'appointment' | 'found'

/** One order with everything the shop knows about it. Only steps that are possible now have a button. */
export function OrderPage({ shop, id, onBack }: { shop: Shop; id: string; onBack: () => void }) {
  const load = useCallback(() => api(`${shop.path}/orders/${id}`, partnerOrderSchema), [id, shop.path])
  const { data: order, error, reload, change } = useLoad(load, 12_000, `laundry:order:${id}`)
  const { act, busy } = useAct()
  const [sheet, setSheet] = useState<SheetName>()
  const [over, setOver] = useState<'inspect' | 'pack'>()
  const today = useToday()
  const close = useCallback(() => (over ? setOver(undefined) : sheet ? setSheet(undefined) : onBack()), [onBack, over, sheet])
  useBack(over || sheet ? undefined : onBack)
  if (!order) return <Page onBack={onBack} title="Order">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>

  const show = (next: PartnerOrder) => {
    change(() => next)
    setSheet(undefined)
    setOver(undefined)
  }
  const send = (path: string, body: object = {}, done = '') => act(async () => show(await changeOrder(shop, path, body)), done)
  const ofOrder = (path: string, body: object = {}, done = '') => send(`/orders/${id}${path}`, body, done)
  if (over === 'inspect') return <InspectPage onBack={close} onDone={show} order={order} shop={shop} />
  if (over === 'pack') return <PackPage onBack={close} onDone={show} order={order} shop={shop} />

  const actions = actionsFor(order, shop.may)
  const task = [...order.tasks].reverse().find(({ status }) => ['open', 'assigned', 'arrived', 'carrying'].includes(status))
  const press = (action: Action) => {
    if (action === 'inspect' || action === 'pack') return setOver(action)
    if (action === 'accept' || action === 'start' || action === 'arrive') return void ofOrder(`/${action}`)
    setSheet(action)
  }
  const isWorkedOn = ['processing', 'quality_check'].includes(order.status) || (order.hasSplitConsent && ['ready', 'out_for_delivery'].includes(order.status))
  const isOver = ['completed', 'cancelled', 'declined', 'expired', 'returned'].includes(order.status)
  const canManage = shop.may('manage') || shop.may('counter')
  const canSew = order.items.some(({ service }) => service === 'tailoring' || service === 'alterations')
  const quote = order.quotes[0]
  const share = () => void Share.share({ message: receiptOf(shop, order) }).catch(() => {})

  return (
    <Page
      action={order.customer.phone ? <RoundButton icon={Phone} label="Call the customer" onPress={() => void Linking.openURL(`tel:+91${order.customer.phone}`)} /> : undefined}
      onBack={onBack}
      onRefresh={reload}
      overlay={sheet && <Sheets busy={busy} name={sheet} onClose={close} onOrder={ofOrder} onTask={(path, body, done) => send(`/tasks/${task?.id}${path}`, body, done)} order={order} shop={shop} task={task} />}
      title={`#${order.number}`}
    >
      <Box alert={order.isLate}>
        <Row><Fill><Strong>{shopStateNames[order.status]}</Strong></Fill>{order.isExpress && <Tag label="Express" tone="warning" />}<Tag label={order.isLate ? 'Late' : order.origin === 'counter' ? 'Counter' : 'App'} tone={toneOf(order)} /></Row>
        {waitingFor(order) !== '' && <Text tone="muted">{waitingFor(order)}</Text>}
        {(order.kind === 'visit' ? !isOver : order.status === 'pending' || order.status === 'accepted') && <Text size="caption">{`${order.kind === 'visit' ? 'Visit' : 'Comes in'}: ${windowText(order.startAt, today)}`}</Text>}
        {!isOver && order.kind === 'collect' && <Text size="caption">{`Promised: ${windowText(order.dueAt, today)}`}</Text>}
        {task?.leg === 'return' && task.windowAt !== order.dueAt && <Text size="caption">{`Goes back: ${windowText(task.windowAt, today)}`}</Text>}
        {task?.failReason ? <Text tone="danger">{`Could not deliver: ${task.failReason}`}</Text> : null}
        {actions.map((action, i) => <Button busy={busy} key={action} label={actionNames[action]} onPress={() => press(action)} tone={i || action === 'money' ? 'soft' : 'primary'} />)}
        {order.status === 'pending' && canManage && <Link danger label="Decline" onPress={() => setSheet('decline')} />}
        {task?.status === 'open' && task.by === 'infinity' && canManage && <Link label="Ask the riders again" onPress={() => void send(`/tasks/${task.id}/ask`, {}, 'The riders were asked again.')} />}
      </Box>

      {order.customer.name !== '' && (
        <Card title={order.customer.name}>
          <Text tone="muted">{`+91 ${order.customer.phone}`}</Text>
          {order.pickupAddress && <Text>{`${order.kind === 'visit' ? 'Visit' : 'Pickup'}: ${[order.pickupAddress.line, order.pickupAddress.landmark, order.pickupAddress.city].filter(Boolean).join(', ')}`}</Text>}
          {order.pickupAddress && order.kind === 'visit' && <Link label="Show the way" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${order.pickupAddress?.location.latitude},${order.pickupAddress?.location.longitude}`)} />}
          {order.returnAddress && <Text>{`Return: ${[order.returnAddress.line, order.returnAddress.landmark, order.returnAddress.city].filter(Boolean).join(', ')}`}</Text>}
          {order.note !== '' && <Text>{`Note: ${order.note}`}</Text>}
          {order.preferences.length > 0 && <Text>{`Wishes: ${order.preferences.map((one) => preferenceNames[one]).join(', ')}`}</Text>}
          {order.spendLimitPaise > 0 && <Text>{`May spend up to ${rupees(order.spendLimitPaise)}`}</Text>}
          <Pictures label="Photo of the customer" photos={order.photos} />
          {order.kind === 'visit' && !isOver && shop.may('manage') && <Link label={order.assignedStaffId ? 'Give the visit to someone else' : 'Who does the visit?'} onPress={() => setSheet('assign')} />}
        </Card>
      )}
      {order.rewashOf !== '' && <Box alert><Strong>{`Free repeat of #${order.rewashOf}`}</Strong><Text tone="muted">Only the items below. There is no charge.</Text></Box>}

      <Card title={order.kind === 'visit' ? 'The work' : 'Items'}>
        {order.items.map((item) => {
          const later = laterStages(stagesOf(item.service), item.stage)
          const canMove = isWorkedOn && order.kind === 'collect' && item.isAccepted && later.length > 0 && shop.may('work')
          const canCheck = isWorkedOn && item.isAccepted && item.stage === 'quality_check' && !item.isChecked && shop.may('quality')
          return (
            <Box key={item.id}>
              <Row>
                <Fill><Strong>{`${item.name}${item.tag ? ` · ${item.tag}` : ''}`}</Strong><Text size="caption" tone="muted">{[services[item.service].name, quantityText(item.accepted ?? item.declared, item.unit), item.received > 0 && `${item.received} pcs`, item.linePaise > 0 && rupees(item.linePaise)].filter(Boolean).join(' · ')}</Text></Fill>
                <Tag label={!item.isAccepted ? 'Goes back' : item.isChecked && item.stage === 'quality_check' ? 'Checked' : stageNames[item.stage]} tone={!item.isAccepted ? 'warning' : item.isRework && item.stage !== 'packed' ? 'danger' : item.stage === 'packed' || item.isChecked ? 'success' : 'info'} />
              </Row>
              {(item.refusal || item.condition) !== '' && <Text size="caption">{item.refusal || item.condition}</Text>}
              {(item.color || item.material) !== '' && <Text size="caption" tone="muted">{[item.color, item.material].filter(Boolean).join(', ')}</Text>}
              <Pictures label={`Photo of ${item.name}`} photos={item.photos} />
              {canMove && <Choices label="Move to" onPress={(to) => void ofOrder(`/items/${item.id}/move`, { to })} options={later.map((stage) => [stage, stageNames[stage]] as const)} value={undefined} />}
              {canCheck && <CheckItem busy={busy} onSend={(body) => ofOrder(`/items/${item.id}/check`, body)} work={services[item.service].work} />}
            </Box>
          )
        })}
        {order.hasSplitConsent && <Text size="caption" tone="success">The customer agreed to get it in two parts.</Text>}
      </Card>
      {order.bagList.length > 0 && <Card title="Bags">{order.bagList.map((bag) => <Line key={bag.code} name={`${bag.code}${bag.rack ? ` · rack ${bag.rack}` : ''}`}>{bag.isMissing ? 'Missing' : { customer: 'Customer', rider: 'Rider', shop: 'Shop' }[bag.holder]}</Line>)}</Card>}
      {order.found.length > 0 && (
        <Card title="Found in the clothes">
          {order.found.map((one) => <Box key={one.at}><Strong>{one.name}</Strong><Text size="caption" tone="muted">{timeText(one.at, today)}</Text><Pictures label={`Photo of ${one.name}`} photos={one.photos} /></Box>)}
          {!isOver && order.status !== 'delivered' && <Text tone="danger">Keep it locked away and put it in the bag when you give it back.</Text>}
        </Card>
      )}
      {quote && (
        <Card title={`Quote ${quote.version}`}>
          <Line name="Before">{rupees(quote.oldPaise)}</Line><Line name="Now">{rupees(quote.totalPaise)}</Line>
          <Text tone="muted">{{ approved: 'Agreed.', rejected: 'The customer said no.', sent: 'Waits for an answer. Silence is not a yes.', superseded: 'The customer asked to check again.' }[quote.status]}</Text>
          {quote.answer !== '' && <Text>{quote.answer}</Text>}
        </Card>
      )}
      {order.bill.totalPaise + order.paidPaise > 0 && (
        <Card action="Share" onAction={share} title="Bill">
          <Line name="Service">{rupees(order.bill.servicePaise)}</Line>
          {order.bill.pickupPaise + order.bill.returnPaise > 0 && <Line name={order.kind === 'visit' ? 'Visit' : 'Pickup and return'}>{rupees(order.bill.pickupPaise + order.bill.returnPaise)}</Line>}
          {order.bill.platformPaise > 0 && <Line name="Platform fee">{rupees(order.bill.platformPaise)}</Line>}
          {order.bill.discountPaise > 0 && <Line name="Coupon">{rupees(-order.bill.discountPaise)}</Line>}
          <Line name="Total">{rupees(order.bill.totalPaise)}</Line>
          {order.coveredPaise > 0 && <Text tone="success">{`The plan of the customer paid ${rupees(order.coveredPaise)}.`}</Text>}
          <Line name="Paid">{rupees(order.paidPaise - order.refundPaise)}</Line>
          <Text tone={order.duePaise ? 'danger' : 'success'}>{order.duePaise ? `${rupees(order.duePaise)} still to pay, ${order.payBy === 'cash' ? 'in cash' : 'in the app'}` : 'Paid'}</Text>
        </Card>
      )}
      {(canSew || order.appointments.length > 0) && (
        <Card title="Fittings">
          {order.appointments.map((one) => (
            <Box key={one.id}>
              <Row><Fill><Strong>{one.kind === 'fitting' ? 'Fitting' : 'Measuring'}</Strong><Text size="caption" tone="muted">{`${windowText(one.startAt, today)}, ${one.place === 'home' ? 'at the customer' : 'in the shop'}`}</Text></Fill><Tag label={one.status} tone={one.status === 'done' ? 'success' : 'neutral'} /></Row>
              {one.notes !== '' && <Text>{one.notes}</Text>}
              {one.status === 'planned' && shop.may('visit') && <CloseFitting busy={busy} onSend={(body) => ofOrder(`/appointments/${one.id}/close`, body)} />}
            </Box>
          ))}
          {!isOver && (shop.may('visit') || shop.may('counter')) && <Link label="Plan a fitting or measuring" onPress={() => setSheet('appointment')} />}
          {order.measurements.map((one) => <Text key={one.label}>{`${one.label}: ${Object.entries(one.values).map(([name, value]) => `${name} ${value}`).join(', ')} ${one.unit}`}</Text>)}
        </Card>
      )}
      {order.claims.map((claim) => <Box alert={claim.status !== 'closed'} key={claim.id}><Strong>{`${problemNames[claim.problem]} · ${claim.number}`}</Strong><Text>{claim.details}</Text>{claim.decisionNote !== '' && <Text tone="muted">{claim.decisionNote}</Text>}</Box>)}
      <Card title="What happened">
        {order.events.map((event, i) => <Text key={`${event.at}-${i}`} size="caption">{`${timeText(event.at, today)}  ${shopStateNames[event.status]}${event.reason ? `: ${event.reason}` : ''}`}</Text>)}
        {order.workLogs.slice(-12).map((log, i) => <Text key={`${log.at}-${i}`} size="caption" tone="muted">{`${timeText(log.at, today)}  ${order.items.find((item) => item.id === log.itemId)?.name ?? ''}: ${stageNames[log.to]}${log.isRework ? ' again' : ''}${log.note ? `, ${log.note}` : ''}`}</Text>)}
      </Card>
      {order.kind === 'collect' && ['received', 'awaiting_approval', 'confirmed', 'processing', 'quality_check', 'ready', 'return_requested'].includes(order.status) && <Link label="Something was in the clothes" onPress={() => setSheet('found')} />}
      {!isOver && canManage && order.kind === 'collect' && !['pending', 'delivered'].includes(order.status) && <Link label="It takes longer: choose a new time" onPress={() => setSheet('due')} />}
      {['collected', 'received', 'awaiting_approval', 'confirmed'].includes(order.status) && order.kind === 'collect' && (shop.may('manage') || shop.may('inspect')) && <Link danger label="Give it back without work" onPress={() => setSheet('give-back')} />}
      {order.status === 'accepted' && canManage && <Link danger label="Cancel this order" onPress={() => setSheet('decline')} />}
    </Page>
  )
}

function CheckItem({ work, busy, onSend }: { work: readonly (keyof typeof stageNames)[]; busy: boolean; onSend: (body: object) => Promise<boolean> }) {
  const [isBad, setBad] = useState(false)
  const [note, setNote] = useState('')
  const [backTo, setBackTo] = useState(work[0])
  if (!isBad) return <Row><Fill><Button busy={busy} label="Good" onPress={() => void onSend({ isGood: true })} /></Fill><Fill><Button label="Do it again" onPress={() => setBad(true)} tone="danger" /></Fill></Row>
  return (
    <>
      <Input label="What is wrong?" maxLength={300} onChangeText={setNote} value={note} />
      <Choices label="Back to" onPress={setBackTo} options={work.map((stage) => [stage, stageNames[stage]] as const)} value={backTo} />
      <Button busy={busy} disabled={note.trim().length < 3} label="Send it back" onPress={() => void onSend({ backTo, isGood: false, note })} tone="danger" />
    </>
  )
}
function CloseFitting({ busy, onSend }: { busy: boolean; onSend: (body: object) => Promise<boolean> }) {
  const [notes, setNotes] = useState('')
  return (
    <>
      <Input label="What has to be changed? (part of the agreed price)" maxLength={1000} multiline onChangeText={setNotes} value={notes} />
      <Row><Fill><Button busy={busy} label="Done" onPress={() => void onSend({ notes, status: 'done' })} /></Fill><Fill><Button busy={busy} label="Did not come" onPress={() => void onSend({ notes, status: 'missed' })} tone="soft" /></Fill></Row>
      <Text size="caption" tone="muted">A new design needs a new price: inspect the order again before you cut.</Text>
    </>
  )
}

type Send = (path: string, body?: object, done?: string) => Promise<boolean>
/** The small forms over an order. Each has one id for its action, so sending it twice changes nothing twice. */
function Sheets({ name, shop, order, task, busy, onOrder, onTask, onClose }: { name: SheetName; shop: Shop; order: PartnerOrder; task: PartnerOrder['tasks'][number] | undefined; busy: boolean; onOrder: Send; onTask: Send; onClose: () => void }) {
  const [operation] = useState(newUuid)
  const [count, setCount] = useState(order.bags)
  const [codes, setCodes] = useState<string[]>([])
  const [text, setText] = useState('')
  const [amount, setAmount] = useState(inForm(order.duePaise))
  const [method, setMethod] = useState<'cash' | 'upi'>('cash')
  const [staffId, setStaffId] = useState<string | null>(name === 'assign' ? order.assignedStaffId : null)
  const [window, setWindow] = useState<Window>()
  const [photos, setPhotos] = useState<string[]>([])
  const [kind, setKind] = useState<'measure' | 'fitting'>('fitting')
  const [place, setPlace] = useState<'shop' | 'home'>('shop')
  const reason = <Input label="Why? The customer reads this" maxLength={300} multiline onChangeText={setText} value={text} />
  const hasReason = text.trim().length >= 3
  const code = <Input keyboardType="number-pad" label="4-digit code of the customer" maxLength={4} onChangeText={(typed) => setText(typed.replace(/\D/g, ''))} value={text} />
  const frame = (title: string, children: ReactNode) => <Sheet onClose={onClose} title={title}>{children}</Sheet>

  switch (name) {
    case 'receive':
      return frame('Count the bags together', <>
        <Count label="Bags" max={30} min={1} onChange={setCount} value={count} /><Text tone="muted">{`Label them ${Array.from({ length: count }, (_, i) => `B${String(i + 1).padStart(2, '0')}`).join(', ')}. The customer gets a receipt in the app at once.`}</Text>
        <Button busy={busy} label="We have the bags" onPress={() => void onOrder('/receive', { count, operation })} />
      </>)
    case 'scan-in': {
      const expected = order.bagList.filter((bag) => bag.holder === 'rider' && task?.bagCodes.includes(bag.code)).map((bag) => bag.code)
      const missing = expected.filter((one) => !codes.includes(one))
      return frame('Which bags did the rider bring?', <>
        <BagCheck expected={expected} onChange={setCodes} value={codes} />
        {codes.length > 0 && missing.length > 0 && <><Text tone="danger">{`${missing.join(', ')} is missing. Look in the vehicle first. Without it, our team is told and the rider stays responsible.`}</Text><Input label="What do you know about it?" maxLength={300} onChangeText={setText} value={text} /></>}
        <Button busy={busy} disabled={!codes.length} label={missing.length && codes.length ? `Take in only ${codes.join(', ')}` : 'Take them in'} onPress={() => void onTask('/take-in', { bagCodes: codes, note: text, operation })} tone={missing.length && codes.length ? 'danger' : 'primary'} />
      </>)
    }
    case 'hand-out':
      return frame(`Give the bags to ${task?.rider?.name ?? 'the rider'}`, <>
        <BagCheck expected={task?.bagCodes ?? []} onChange={setCodes} value={codes} />
        <Button busy={busy} disabled={codes.length !== (task?.bagCodes.length ?? 0)} label="The rider has them" onPress={() => void onTask('/hand-out', { bagCodes: codes, operation })} />
      </>)
    case 'release':
      return frame('Hand it over at the counter', <>
        {order.duePaise > 0 && order.status === 'ready' && <Text tone="danger">{`${rupees(order.duePaise)} is still to pay. Take the money first.`}</Text>}
        <Text tone="muted">{`Give these bags: ${task?.bagCodes.join(', ') ?? ''}. The code is in the customer's order.`}</Text>{code}
        <Button busy={busy} disabled={text.length !== 4} label="The customer has it" onPress={() => void onTask('/release', { code: text, operation })} />
      </>)
    case 'money':
      return frame('Take money', <>
        <Text tone="muted">{`Still to pay: ${rupees(order.duePaise)}. This money stays with you, and Infinity does not pay it out again.`}</Text>
        <Input keyboardType="decimal-pad" label="Amount (₹)" maxLength={9} onChangeText={setAmount} value={amount} />
        <Choices label="How?" onPress={setMethod} options={[['cash', 'Cash'], ['upi', 'My own UPI']] as const} value={method} /><Input label="Note (optional)" maxLength={120} onChangeText={setText} value={text} />
        <Button busy={busy} disabled={!toPaise(amount)} label="Write it down" onPress={() => void onOrder('/money', { amountPaise: toPaise(amount), method, note: text, operation }, 'Written down.')} />
      </>)
    case 'start-visit':
      return frame('Start code', <><Text tone="muted">The customer says it only after agreeing with the price.</Text>{code}<Button busy={busy} disabled={text.length !== 4} label="Start the work" onPress={() => void onOrder('/start-visit', { code: text })} /></>)
    case 'finish-visit':
      return frame('The work is done', <>
        {order.spendLimitPaise > 0 && <Input keyboardType="decimal-pad" label={`Spent for the customer (₹), at most ${rupees(order.spendLimitPaise)}`} maxLength={9} onChangeText={setAmount} value={amount === inForm(order.duePaise) ? '' : amount} />}
        <PhotoLine label={order.spendLimitPaise > 0 ? 'Add the receipts and the finished work' : 'Add a photo of the finished work'} onChange={setPhotos} photos={photos} /><Input label="Note (optional)" maxLength={500} multiline onChangeText={setText} value={text} />
        {order.duePaise > 0 && order.payBy === 'cash' && <Text tone="danger">{`Take ${rupees(order.duePaise)} in cash now${order.spendLimitPaise > 0 ? ', and what you spent' : ''}.`}</Text>}
        <Button busy={busy} label="Finish" onPress={() => void onOrder('/finish-visit', { note: text, photos, spentPaise: order.spendLimitPaise > 0 && amount !== inForm(order.duePaise) ? (toPaise(amount || '0') ?? 0) : 0 }, 'Finished.')} />
      </>)
    case 'give-rider':
      return frame('Who drives?', <><StaffChoice label="Your people" onChange={setStaffId} permission="ride" shop={shop} value={staffId} /><Button busy={busy} disabled={!staffId} label="Give the journey" onPress={() => void onTask('/give', { staffId })} /></>)
    case 'send':
      return frame(order.returnBy === 'counter' ? 'Ready for the customer' : 'Plan the way back', <>
        <Text tone="muted">{order.returnBy === 'counter' ? 'The customer gets a code and fetches it here.' : order.returnBy === 'infinity' ? 'An Infinity rider is asked shortly before the time.' : 'Choose who brings it.'}</Text>
        {order.returnBy !== 'counter' && <WindowChoice days={7} label="When? Without a choice: as promised" onChange={setWindow} shop={shop} value={window} />}
        {order.returnBy === 'own' && <StaffChoice label="Who drives?" onChange={setStaffId} permission="ride" shop={shop} value={staffId} />}
        <Button busy={busy} label={order.returnBy === 'counter' ? 'Tell the customer' : 'Plan it'} onPress={() => void onOrder('/send', { bagCodes: [], staffId, window: window ?? null })} />
      </>)
    case 'assign':
      return frame('Who does the visit?', <><StaffChoice label="Your people" onChange={setStaffId} permission="visit" shop={shop} value={staffId} /><Button busy={busy} label="Save" onPress={() => void onOrder('/assign', { staffId })} /></>)
    case 'appointment':
      return frame('Plan an appointment', <>
        <Choices label="What for?" onPress={setKind} options={[['fitting', 'Fitting'], ['measure', 'Measuring']] as const} value={kind} /><Choices label="Where?" onPress={setPlace} options={[['shop', 'In the shop'], ['home', 'At the customer']] as const} value={place} />
        <WindowChoice label="When?" onChange={setWindow} shop={shop} value={window} /><StaffChoice label="Who?" onChange={setStaffId} permission="visit" shop={shop} value={staffId} />
        <Button busy={busy} disabled={!window} label="Plan it" onPress={() => void onOrder('/appointments', { ...window, kind, place, staffId })} />
      </>)
    case 'found':
      return frame('What was in the clothes?', <><Text tone="muted">Money, keys or jewellery. The customer is told at once, and it goes back with the bags.</Text><Input label="What is it? Count money together with someone" maxLength={120} onChangeText={setText} value={text} /><PhotoLine label="Add a photo of it" onChange={setPhotos} photos={photos} /><Button busy={busy} disabled={text.trim().length < 2} label="Write it down" onPress={() => void onOrder('/found', { name: text, photos }, 'Written down. The customer knows it.')} /></>)
    case 'due':
      return frame('A new time', <><Text tone="muted">Tell the customer before the promise is broken. The first promise stays visible.</Text><WindowChoice label="Ready on" onChange={setWindow} shop={shop} value={window} />{reason}<Button busy={busy} disabled={!window || !hasReason} label="Tell the customer" onPress={() => void onOrder('/due', { due: window, reason: text })} /></>)
    case 'give-back':
      return frame('Give it back without work?', <><Text tone="muted">The customer pays nothing. Everything goes back as it came.</Text>{reason}<Button busy={busy} disabled={!hasReason} label="Give it back" onPress={() => void onOrder('/give-back', { reason: text })} tone="danger" /></>)
    case 'decline':
      return frame('Say no to this order?', <><Text tone="muted">All of the money goes back, and the customer chooses another shop.</Text>{reason}<Button busy={busy} disabled={!hasReason} label="Say no" onPress={() => void onOrder('/decline', { reason: text })} tone="danger" /></>)
  }
}

/** The receipt as text, to print or to send. */
export function receiptOf(shop: Pick<Shop, 'name' | 'addressLine' | 'city' | 'phone'>, order: PartnerOrder) {
  const lines = [
    `Order #${order.number}`, `Customer: ${order.customer.name}, ${order.customer.phone}`, order.bagList.length ? `Bags: ${order.bagList.filter(({ kind }) => kind === (order.bagList.some((bag) => bag.kind === 'out') ? 'out' : 'in')).map(({ code }) => code).join(', ')}` : '', '',
    ...order.items.filter(({ isAccepted }) => isAccepted).map((item) => `${item.name}, ${quantityText(item.accepted ?? item.declared, item.unit)}: ${rupees(item.linePaise)}`), order.preferencePaise ? `Extra wishes: ${rupees(order.preferencePaise)}` : '',
    order.bill.pickupPaise + order.bill.returnPaise ? `Pickup and return: ${rupees(order.bill.pickupPaise + order.bill.returnPaise)}` : '', order.bill.platformPaise ? `Platform fee: ${rupees(order.bill.platformPaise)}` : '', order.bill.discountPaise ? `Coupon: ${rupees(-order.bill.discountPaise)}` : '',
    `Total: ${rupees(order.bill.totalPaise)}`, `Paid: ${rupees(order.paidPaise - order.refundPaise)}`, `Still to pay: ${rupees(order.duePaise)}`,
  ]
  return [shop.name, `${shop.addressLine}, ${shop.city}, ${shop.phone}`, '', ...lines.filter((line, i) => line !== '' || i === 3)].join('\n')
}
