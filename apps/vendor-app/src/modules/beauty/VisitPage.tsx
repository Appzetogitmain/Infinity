import { useCallback, useState } from 'react'
import { Linking, View } from 'react-native'
import { appointmentSchema, clientNoteSchema, slotListSchema } from '@shared/contracts/beauty'
import type { AppointmentDto, AppointmentItemDto, SalonStep, VisitItem } from '@shared/contracts/beauty'
import { CalendarClock, CircleX, MapPin, NotebookPen, Phone, UserX } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Failed, Fill, Heading, Input, Link, Loading, MenuRow, Page, Row, Sheet, Strong, Tag, Text, useNow, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { salonPath } from './data'
import type { Setup } from './data'
import { Avatar, Steps, Tile, Tiles } from './look'
import { addDays, canBill, canPropose, dateOf, isLive, isWaiting, rupees, showDay, showTime, statusNames, statusTone, stepOf, toList, visitSteps } from './model'
import { DayStepper, ReasonSheet, ToggleRow, useAct, useToday } from './parts'
import { ItemPicker } from './Picker'
import { SlideToAccept } from './Slide'

type Open =
  | { name: 'decline' | 'cancel' | 'move' | 'add' | 'bill' | 'note' }
  | { name: 'patch' | 'finish' | 'drop' | 'change'; item: AppointmentItemDto }

const itemStates = {
  done: ['Finished', 'success'],
  planned: ['Planned', 'neutral'],
  proposed: ['Customer must agree', 'warning'],
  refused: ['Taken off', 'danger'],
  started: ['Started', 'info'],
} as const
const patchNames = { exception: 'not needed', passed: 'passed', reacted: 'reacted' } as const

/** One visit, with everything the salon can do at this moment: from the answer to the bill. */
export function VisitPage({ salonId, id, setup, onBack, onChanged }: { salonId: string; id: string; setup: Setup; onBack: () => void; onChanged: () => void }) {
  const path = `${salonPath(salonId)}/visits/${id}`
  const load = useCallback(() => api(path, appointmentSchema), [path])
  // The customer may answer a proposal or cancel while this is open.
  const { data: visit, error, reload, change } = useLoad(load, 10_000)
  const { act, busy } = useAct()
  const [open, setOpen] = useState<Open>()
  const close = useCallback(() => setOpen(undefined), [])
  const now = useNow()

  if (!visit) {
    return (
      <Page onBack={onBack} title="Visit">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </Page>
    )
  }

  const send = async (to: string, body?: object) => {
    const worked = await act(async () => {
      const next = await api(`${path}${to}`, appointmentSchema, { method: 'POST', ...(body ? { body } : {}) })
      change(() => next)
      setOpen(undefined)
      onChanged()
    })
    // It may have changed in the meantime, for example because the customer cancelled.
    if (!worked) void reload()
    return worked
  }
  const step = (body: SalonStep) => void send('/status', body)
  const { status } = visit
  const today = dateOf(now)
  const isToday = dateOf(visit.startAt) === today
  const canDrop = canPropose(status)
  const { address } = visit
  const steps = stepOf(status)
  const facts = [visit.isWalkIn && 'Walk-in', visit.isRepair && 'Free repair', visit.isForChild && 'Child with an adult', address && 'At their home'].filter(Boolean).join(', ')
  const canCancel = status === 'confirmed' || status === 'on_the_way' || status === 'checked_in'

  /** The next thing to do, always at the bottom of the screen. */
  const bar = isWaiting(visit) ? (
    <View style={{ gap: 10 }}>
      <SlideToAccept busy={busy} label={status === 'requested' ? 'Slide to accept' : 'Slide to accept the time'} onDone={() => send('/status', { to: 'confirmed' })} />
      <Button disabled={busy} label={status === 'requested' ? 'Reject' : 'Cancel visit'} onPress={() => setOpen({ name: status === 'requested' ? 'decline' : 'cancel' })} tone="danger" />
    </View>
  ) : status === 'confirmed' && isToday ? (
    <Button busy={busy} label={address ? 'I am on the way' : 'Customer has arrived'} onPress={() => step({ to: address ? 'on_the_way' : 'checked_in' })} />
  ) : status === 'on_the_way' ? (
    <Button busy={busy} label="I am at the customer" onPress={() => step({ to: 'checked_in' })} />
  ) : status === 'in_service' ? (
    <>
      {!canBill(visit) && <Text size="caption" tone="muted">Finish every service first, or take it off.</Text>}
      <Button disabled={!canBill(visit) || busy} label={visit.duePaise ? `Collect ${rupees(visit.duePaise)}` : 'Close the bill'} onPress={() => setOpen({ name: 'bill' })} />
    </>
  ) : undefined

  const overlay = () => {
    if (!open) return undefined
    switch (open.name) {
      case 'decline':
        return <ReasonSheet action="Reject" busy={busy} note="Anything already paid goes back to the customer." onClose={close} onSend={(reason) => step({ reason, to: 'declined' })} title="Reject this booking?" />
      case 'cancel':
        return <ReasonSheet action="Cancel the visit" busy={busy} note="Anything already paid goes back to the customer." onClose={close} onSend={(reason) => step({ reason, to: 'cancelled' })} title="Cancel this visit?" />
      case 'drop':
        return <ReasonSheet action="Take it off" busy={busy} note="If this is the only service, the whole visit is cancelled." onClose={close} onSend={(reason) => void send(`/items/${open.item.id}/drop`, { reason })} title={`Take off ${open.item.name}?`} />
      case 'move':
        return <MoveSheet busy={busy} onClose={close} onMove={(body) => void send('/move', body)} path={path} setup={setup} visit={visit} />
      case 'add':
      case 'change': {
        const replaces = open.name === 'change' ? open.item : undefined
        const propose = (item: VisitItem) => void send('/items', { ...item, replacesId: replaces?.id ?? null })
        return (
          <Sheet onClose={close} title={replaces ? `Change ${replaces.name}` : 'Add a service'}>
            <Text tone="muted">{visit.isWalkIn ? 'Ask the customer first. It is added at once.' : 'The customer sees the price in the app and has to agree.'}</Text>
            <ItemPicker action={visit.isWalkIn ? 'Save' : 'Ask the customer'} busy={busy} onPick={propose} setup={setup} {...(replaces ? { only: replaces.serviceId } : {})} />
          </Sheet>
        )
      }
      case 'patch':
        return <PatchSheet busy={busy} item={open.item} onClose={close} onSend={(body) => void send(`/items/${open.item.id}/patch-test`, body)} />
      case 'finish':
        return <FinishSheet busy={busy} item={open.item} onClose={close} onSend={(body) => void send(`/items/${open.item.id}/finish`, body)} setup={setup} />
      case 'bill':
        return <BillSheet busy={busy} onClose={close} onSend={(body) => void send('/bill', body)} visit={visit} />
      case 'note':
        return <NoteSheet onClose={close} path={path} />
    }
  }

  return (
    <Page bar={bar} onBack={onBack} onRefresh={reload} overlay={overlay()} title={`Visit #${visit.number}`}>
      <Box>
        <Row>
          <Avatar name={visit.customer.name} size={48} />
          <Fill>
            <Strong>{visit.customer.name || 'Customer'}</Strong>
            {facts ? <Text size="caption" tone="muted">{facts}</Text> : null}
          </Fill>
          <Tag label={statusNames[status]} tone={statusTone(status)} />
        </Row>
        <Text size="title">{showTime(visit.startAt)} to {showTime(visit.endAt)}</Text>
        <Text tone="muted">{showDay(dateOf(visit.startAt), today)}</Text>
        {steps !== undefined && <Steps at={steps} names={address ? ['Booked', 'Arrived', 'Working', 'Paid'] : visitSteps} />}
        {address && <Text>{[address.line, address.landmark, address.city, address.pincode].filter(Boolean).join(', ')}</Text>}
        {visit.answerBy && isWaiting(visit) && <Text tone="danger">Answer by {showTime(visit.answerBy)}, or it is cancelled.</Text>}
        {status === 'rescheduled' && visit.movedBy === 'salon' && <Text tone="muted">Waiting for the customer to accept the new time.</Text>}
        {visit.reason ? <Text tone="muted">Reason: {visit.reason}</Text> : null}
        {visit.note ? <Text tone="muted">Note: {visit.note}</Text> : null}
      </Box>
      {(visit.customer.phone || address || visit.mayKeepNotes || status === 'confirmed') && (
        <Tiles>
          {visit.customer.phone ? <Tile icon={Phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${visit.customer.phone}`)} /> : null}
          {address && <Tile icon={MapPin} label="Map" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${address.location.latitude},${address.location.longitude}`)} />}
          {visit.mayKeepNotes && <Tile icon={NotebookPen} label="Notes" onPress={() => setOpen({ name: 'note' })} />}
          {status === 'confirmed' && <Tile icon={CalendarClock} label="Move" onPress={() => setOpen({ name: 'move' })} />}
        </Tiles>
      )}

      <HealthCard visit={visit} />

      <Heading>Services</Heading>
      {visit.items.map((item) => {
        const [label, tone] = itemStates[item.state]
        const inSalon = status === 'checked_in' || status === 'in_service'
        const needsTest = item.needsPatchTest && !item.patchTest
        return (
          <Box alert={item.allergyWarnings.length > 0 && item.state !== 'refused'} key={item.id}>
            <Row>
              <Fill><Strong>{item.name}</Strong></Fill>
              <Tag label={label} tone={tone} />
            </Row>
            <Text size="caption" tone="muted">{[item.option, ...item.addons].join(', ')}, {rupees(item.pricePaise)}{item.isFromPlan ? ', paid with a package' : ''}</Text>
            <Text size="caption" tone="muted">{showTime(item.startAt)} to {showTime(item.endAt)}, {item.staff.name}{item.chair ? `, ${item.chair}` : ''}</Text>
            {item.allergyWarnings.length > 0 && <Text tone="danger">Allergy: this service uses {item.allergyWarnings.join(', ')}.</Text>}
            {item.needsPatchTest && <Text size="caption" tone={needsTest ? 'danger' : 'muted'}>Patch test: {item.patchTest ? patchNames[item.patchTest.result] : 'not done yet'}</Text>}
            {item.state === 'planned' && canDrop && (
              <>
                {needsTest && <Button disabled={busy} label="Record the patch test" onPress={() => setOpen({ item, name: 'patch' })} tone="soft" />}
                {inSalon && !needsTest && (
                  <Button
                    busy={busy}
                    label={item.safetyCheck === 'tools' ? 'Tools are clean: start' : 'Start'}
                    onPress={() => void send(`/items/${item.id}/start`, { toolsCleaned: item.safetyCheck === 'tools' })}
                  />
                )}
                <Row>
                  <Link disabled={busy} label="Change it" onPress={() => setOpen({ item, name: 'change' })} />
                  <Link danger disabled={busy} label="Take it off" onPress={() => setOpen({ item, name: 'drop' })} />
                </Row>
              </>
            )}
            {item.state === 'started' && <Button busy={busy} label="Finish" onPress={() => setOpen({ item, name: 'finish' })} />}
            {item.aftercare ? <Text size="caption" tone="muted">Aftercare: {item.aftercare}</Text> : null}
          </Box>
        )
      })}
      {canPropose(status) && <Button disabled={busy} label="Add a service" onPress={() => setOpen({ name: 'add' })} tone="soft" />}

      <Card title="Bill">
        {visit.travelPaise > 0 && <Row><Fill><Text tone="muted">Of it, travel</Text></Fill><Text tone="muted">{rupees(visit.travelPaise)}</Text></Row>}
        {visit.advancePaise > 0 && <Row><Fill><Text tone="muted">Advance</Text></Fill><Text tone="muted">{rupees(visit.advancePaise)}</Text></Row>}
        {visit.couponPaise > 0 && <Row><Fill><Text tone="muted">Coupon, paid to you by Infinity</Text></Fill><Text tone="muted">-{rupees(visit.couponPaise)}</Text></Row>}
        <Row><Fill><Text>{visit.couponPaise > 0 ? 'Total for the customer' : 'Total'}</Text></Fill><Strong>{rupees(visit.totalPaise)}</Strong></Row>
        <Row><Fill><Text tone="muted">Paid</Text></Fill><Text tone="muted">{rupees(visit.paidPaise)}</Text></Row>
        {visit.duePaise > 0 && <Row><Fill><Text>To collect</Text></Fill><Strong>{rupees(visit.duePaise)}</Strong></Row>}
        {visit.refundPaise > 0 && <Row><Fill><Text tone="muted">Paid back</Text></Fill><Text tone="muted">{rupees(visit.refundPaise)}</Text></Row>}
      </Card>
      {canCancel && (
        <Box>
          {status === 'confirmed' && Date.parse(visit.startAt) < now && <MenuRow danger icon={UserX} onPress={() => { if (!busy) step({ to: 'no_show' }) }} title="Customer did not come" />}
          <MenuRow danger icon={CircleX} onPress={() => setOpen({ name: 'cancel' })} title="Cancel this visit" />
        </Box>
      )}
    </Page>
  )
}

function HealthCard({ visit: { health } }: { visit: AppointmentDto }) {
  const lines = [
    ['Allergies', health.allergies],
    ['Recent treatments', health.recentTreatments],
    ['Skin', health.skinType],
    ['Colour before', health.pastColour],
  ].filter(([, value]) => value)
  if (!lines.length) return null
  return (
    <Card title="Good to know">
      {lines.map(([name, value]) => <Text key={name} tone={name === 'Allergies' ? 'danger' : 'body'}>{name}: {value}</Text>)}
    </Card>
  )
}

/** Free times of a day. The visit's own time counts as free. */
function MoveSheet({ visit, path, setup, busy, onClose, onMove }: { visit: AppointmentDto; path: string; setup: Setup; busy: boolean; onClose: () => void; onMove: (body: { startAt: string; staffId: string | null; reason: string }) => void }) {
  const today = useToday()
  const now = useNow()
  const visitDay = dateOf(visit.startAt)
  const [date, setDate] = useState(visitDay < today ? today : visitDay)
  const [startAt, setStart] = useState('')
  const [staffId, setStaff] = useState('same')
  const [reason, setReason] = useState('')
  const load = useCallback(() => api(`${path}/slots?date=${date}`, slotListSchema), [path, date])
  const { data, error, isLoading } = useLoad(load)
  const planned = visit.items.filter(({ state }) => state === 'planned')
  const others = setup.staff.filter((one) => one.isActive && planned.every(({ serviceId }) => one.serviceIds.includes(serviceId)))
  const times = data?.slots.map((slot) => [slot.startAt, showTime(slot.startAt)] as const) ?? []
  // Another person can also take over at the same time, which is not in the list when the first one is ill.
  const same = date === visitDay && Date.parse(visit.startAt) > now && !times.some(([at]) => at === visit.startAt) ? [[visit.startAt, showTime(visit.startAt)] as const] : []
  return (
    <Sheet onClose={onClose} title="Another time or person">
      <DayStepper date={date} min={today} onChange={(next) => { setDate(next); setStart('') }} today={today} />
      {isLoading ? <Loading /> : error ? <Text tone="danger">{error}</Text> : times.length + same.length ? (
        <Choices label="Free times" onPress={setStart} options={[...same, ...times]} value={startAt} />
      ) : (
        <>
          <Text tone="muted">{data?.emptyReason ?? 'No free time on this day.'}</Text>
          <Link label="Next day" onPress={() => setDate(addDays(date, 1))} />
        </>
      )}
      {others.length > 0 && <Choices label="Who does it?" onPress={setStaff} options={[['same', 'As planned'], ...others.map(({ id, name }) => [id, name] as const)]} value={staffId} />}
      <Input label="Reason (optional)" maxLength={300} onChangeText={setReason} value={reason} />
      <Text size="caption" tone="muted">{visit.isWalkIn ? 'The visit is moved at once.' : 'The customer has to accept. If they do not, the visit is cancelled and everything paid goes back.'}</Text>
      <Button busy={busy} disabled={!startAt} label={visit.isWalkIn ? 'Move' : 'Ask the customer'} onPress={() => onMove({ reason: reason.trim(), staffId: staffId === 'same' ? null : staffId, startAt })} />
    </Sheet>
  )
}

const patchOptions = [['passed', 'No reaction'], ['reacted', 'The skin reacted'], ['exception', 'Not needed']] as const

function PatchSheet({ item, busy, onClose, onSend }: { item: AppointmentItemDto; busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [result, setResult] = useState<(typeof patchOptions)[number][0]>()
  const [note, setNote] = useState('')
  const isMissing = !result || (result === 'exception' && note.trim().length < 5)
  return (
    <Sheet onClose={onClose} title={`Patch test for ${item.name}`}>
      <Choices label="Result" onPress={setResult} options={patchOptions} value={result} />
      <Input label={result === 'exception' ? 'Why is it not needed?' : 'Note (optional)'} maxLength={300} multiline onChangeText={setNote} value={note} />
      {result === 'reacted' && <Text tone="danger">This service is taken off the visit.</Text>}
      <Button busy={busy} disabled={isMissing} label="Save" onPress={() => onSend({ note: note.trim(), result })} />
    </Sheet>
  )
}

function FinishSheet({ item, setup, busy, onClose, onSend }: { item: AppointmentItemDto; setup: Setup; busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const say = useSay()
  const [newBlade, setBlade] = useState(false)
  const [products, setProducts] = useState(() => setup.services.find(({ id }) => id === item.serviceId)?.products.join(', ') ?? '')
  const [record, setRecord] = useState('')
  const [aftercare, setAftercare] = useState('')
  const send = () => {
    // "Colour 5.0 #A12" keeps the batch after the #.
    const used = toList(products).map((part) => {
      const [name = '', batch = ''] = part.split('#')
      return { batch: batch.trim(), name: name.trim() }
    }).filter(({ name }) => name)
    if (item.category === 'skin' && !used.length) return say('Enter the products that were used.')
    if (item.safetyCheck === 'blade' && !newBlade) return say('Confirm that a new blade was used.')
    onSend({ aftercare, newBlade, products: used, record })
  }
  return (
    <Sheet onClose={onClose} title={`Finish ${item.name}`}>
      {item.safetyCheck === 'blade' && <ToggleRow onChange={setBlade} title="A new blade was used" value={newBlade} />}
      <Input label={`Products used${item.category === 'skin' ? '' : ' (optional)'}. Batch after #, commas between them.`} multiline onChangeText={setProducts} placeholder="Aloe gel #A12, Clay mask" value={products} />
      <Input label="What was done (optional, only for the salon)" maxLength={1000} multiline onChangeText={setRecord} value={record} />
      <Input label="Aftercare for the customer (optional)" maxLength={500} multiline onChangeText={setAftercare} value={aftercare} />
      <Button busy={busy} label="Finish" onPress={send} />
    </Sheet>
  )
}

const payOptions = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']] as const
const nextOptions = [['0', 'No'], ['14', '2 weeks'], ['30', '1 month'], ['45', '6 weeks'], ['90', '3 months']] as const

function BillSheet({ visit, busy, onClose, onSend }: { visit: AppointmentDto; busy: boolean; onClose: () => void; onSend: (body: object) => void }) {
  const [paidBy, setPaidBy] = useState<(typeof payOptions)[number][0]>()
  const [next, setNext] = useState<(typeof nextOptions)[number][0]>('0')
  const items = visit.items.filter(isLive)
  return (
    <Sheet onClose={onClose} title="Close the bill">
      {items.map(({ id, name, pricePaise }) => <Row key={id}><Fill><Text>{name}</Text></Fill><Text>{rupees(pricePaise)}</Text></Row>)}
      <Row><Fill><Strong>{visit.duePaise ? 'To collect now' : 'Everything is paid'}</Strong></Fill><Strong>{rupees(visit.duePaise || visit.totalPaise)}</Strong></Row>
      {visit.duePaise > 0 && <Choices label="How did the customer pay?" onPress={setPaidBy} options={payOptions} value={paidBy} />}
      <Choices label="Suggest the next visit?" onPress={setNext} options={nextOptions} value={next} />
      <Button
        busy={busy}
        disabled={visit.duePaise > 0 && !paidBy}
        label="Close the bill"
        onPress={() => onSend({ paidBy: visit.duePaise > 0 ? paidBy : null, suggestedNextDate: next === '0' ? null : addDays(dateOf(Date.now()), Number(next)) })}
      />
    </Sheet>
  )
}

/** What the salon remembers about this customer, with their permission. */
function NoteSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const load = useCallback(() => api(`${path}/note`, clientNoteSchema.nullable()), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Sheet onClose={onClose} title="Notes about this customer">
      {data === undefined ? error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading /> : <NoteForm note={data} onClose={onClose} path={path} />}
    </Sheet>
  )
}
function NoteForm({ note, path, onClose }: { note: z.infer<typeof clientNoteSchema> | null; path: string; onClose: () => void }) {
  const { act, busy } = useAct()
  const [allergies, setAllergies] = useState(note?.allergies ?? '')
  const [formula, setFormula] = useState(note?.formula ?? '')
  const [style, setStyle] = useState(note?.style ?? '')
  const save = async () => {
    if (await act(() => api(`${path}/note`, clientNoteSchema, { body: { allergies, formula, style }, method: 'PUT' }), 'Notes saved.')) onClose()
  }
  return (
    <>
      <Input label="Allergies" maxLength={300} onChangeText={setAllergies} value={allergies} />
      <Input label="Colour formula" maxLength={1000} multiline onChangeText={setFormula} value={formula} />
      <Input label="Style they like" maxLength={1000} multiline onChangeText={setStyle} value={style} />
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </>
  )
}
