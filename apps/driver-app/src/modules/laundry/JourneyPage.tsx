import { useState } from 'react'
import { Alert, Linking, StyleSheet, View } from 'react-native'
import { failReasons } from '@shared/contracts/laundry/driver'
import type { LaundryTaskDto } from '@shared/contracts/laundry/driver'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StreetMap } from '../../StreetMap'
import type { Marker } from '../../StreetMap'
import type { DeliveryPageProps } from '../../delivery/DeliveryPage'
import { failLaundry, moveLaundry } from '../../delivery/api'
import { icons } from '../../delivery/icons'
import { bagLabels, canRelease, describeLaundry, directions, goesToCustomer, isCancelled, isOver, laundryDone, laundryParts, laundryStep, phoneLink } from '../../delivery/model'
import { rupees } from '../../format'
import { Chip, Chips, Page, Problem, Progress, Sheet, SmallButton, Stop, TextBox, Words, styles as shared } from '../../parts'
import { Button, Card, Field, Label, color } from '../../ui'
import { useAction } from '../../useLoad'

const reasonNames: Record<(typeof failReasons)[number], string> = {
  cash_refused: 'Will not pay in cash', customer_absent: 'Nobody is there', other: 'Something else', package_damaged: 'A bag is damaged', shop_closed: 'The shop is closed', too_heavy: 'Too heavy or too many bags', vehicle: 'My vehicle broke down', wrong_address: 'The address is wrong',
}
const openLink = (url: string) => void Linking.openURL(url).catch(() => Alert.alert('Could not open this', 'Please try again.'))
/** An id for one handover. Sent again after a lost answer, it is saved once. */
const newId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => (letter === 'x' ? Math.floor(Math.random() * 16) : 8 + Math.floor(Math.random() * 4)).toString(16))
const digits = (text: string) => text.replace(/\D/g, '')

/** One journey with laundry bags. The customer confirms with a code, and the shop scans every bag: nobody signs for the other side. */
export function JourneyPage({ delivery, deliveries, place, onOpen, onSafety, task }: DeliveryPageProps & { task: LaundryTaskDto }) {
  const insets = useSafeAreaInsets()
  const { busy, error, run } = useAction()
  const [operation, setOperation] = useState(newId)
  const [bags, setBags] = useState(Math.max(1, task.bags))
  const [typed, setTyped] = useState('')
  const [code, setCode] = useState('')
  const [isFailing, setFailing] = useState(false)
  const [isLeaving, setLeaving] = useState(false)
  const { title, body } = describeLaundry(task)
  const step = laundryStep(task)
  const isPickup = task.leg === 'pickup'
  const toCustomer = goesToCustomer(task)
  const target = toCustomer ? task.address.location : task.shop.location
  const labels = bagLabels(bags, typed)

  const markers: Marker[] = []
  if (!isOver(delivery) && place) markers.push({ ...place, id: 'me', kind: 'me', vehicle: 'parcel' })
  if (delivery.store.location) markers.push({ ...delivery.store.location, id: 'store', kind: 'pickup' })
  markers.push({ ...delivery.drop, id: 'drop', kind: 'drop' })
  const fit = !isOver(delivery) && place ? [place, target] : markers

  const change = (send: () => ReturnType<typeof moveLaundry>) =>
    void run(async () => {
      try {
        await deliveries.change(send)
        setOperation(newId())
      } finally {
        setCode('')
      }
    })
  const collect = () => change(() => moveLaundry(task, { bagCodes: labels, code, operation, photo: '', to: 'carrying' }))
  const handOver = () => change(() => moveLaundry(task, { cashPaise: task.cashPaise, code, operation, photo: '', to: 'done' }))
  const askCash = () =>
    task.cashPaise
      ? Alert.alert(`Did you get ${rupees(task.cashPaise)} in cash?`, 'The customer pays you now. This closes the delivery.', [{ style: 'cancel', text: 'Not yet' }, { onPress: handOver, text: 'Yes, I have it' }])
      : handOver()

  return (
    <Page map={<StreetMap covered={insets.top} fit={fit} isFixed markers={markers} style={styles.map} />} onRefresh={deliveries.refresh} part={task.status} subtitle={body} title={title}>
      <Label style={styles.kind}>{`Laundry ${isPickup ? 'pickup' : task.isUnprocessed ? 'return without cleaning' : 'return'} ${task.number}`}</Label>
      <Problem text={deliveries.error} />
      {step && <Progress done={laundryDone(task)} parts={laundryParts[task.leg]} />}
      {task.failReason !== '' && !isCancelled(delivery) && <Card title="It could not be delivered"><Words>{task.failReason}</Words><Words>Bring the bags to the shop. You have them until each one is scanned there.</Words></Card>}

      {!isCancelled(delivery) && (
        <Card>
          <View style={shared.line}>
            <View style={shared.fill}><Label style={shared.muted}>{task.status === 'done' ? 'You earned' : 'You earn'}</Label><Label style={shared.big}>{rupees(task.payPaise)}</Label></View>
            <View style={styles.pay}><Label style={shared.muted}>{task.cashPaise ? (task.status === 'done' ? 'Cash collected' : 'Cash to collect') : 'Bags'}</Label><Label style={shared.strong}>{task.cashPaise ? rupees(task.cashPaise) : String(task.bags)}</Label></View>
          </View>
          {!task.cashPaise && !isOver(delivery) && <Words>Do not take money from the customer, and do not name a price.</Words>}
        </Card>
      )}

      {step && (
        <Card>
          <SmallButton icon={icons.navigate} label="Show the way" onPress={() => openLink(directions(target, toCustomer ? task.address.line : task.shop.address))} />
          {step === 'arrive' && <Button busy={busy} label={isPickup ? 'I have reached the customer' : 'I have reached the shop'} onPress={() => change(() => moveLaundry(task, { to: 'arrived' }))} />}
          {step === 'collect' && (
            <>
              <Words>Put a label on each bag. Do not open closed bags: the shop counts and weighs what is inside.</Words>
              <View style={shared.line}>
                <SmallButton label="−" onPress={() => setBags((now) => Math.max(1, now - 1))} />
                <Label accessibilityLiveRegion="polite" style={shared.strong}>{`${labels.length} ${labels.length === 1 ? 'bag' : 'bags'}: ${labels.join(', ')}`}</Label>
                <SmallButton label="+" onPress={() => setBags((now) => Math.min(30, now + 1))} />
              </View>
              <Field autoCapitalize="characters" autoCorrect={false} label="Numbers on your bags, if they have some" maxLength={200} onChangeText={setTyped} placeholder="BAG17, BAG18" valid={false} value={typed} />
              <Field keyboardType="number-pad" label="Pickup code" maxLength={4} onChangeText={(text) => setCode(digits(text))} placeholder="4 digits from the customer" valid={code.length === 4} value={code} />
              <Button busy={busy} disabled={code.length !== 4} label={`I have ${labels.length} ${labels.length === 1 ? 'bag' : 'bags'}`} onPress={collect} />
            </>
          )}
          {step === 'wait' && <Words style={shared.strong}>{`Show the shop these bags: ${task.bagCodes.join(', ')}. ${isPickup || task.failReason ? 'It scans each one in.' : 'It scans each one out to you.'} This page goes on by itself.`}</Words>}
          {step === 'hand-over' && (
            <>
              <Words>{`${task.bagCodes.length} ${task.bagCodes.length === 1 ? 'bag' : 'bags'}: ${task.bagCodes.join(', ')}. Never leave them with a neighbour.`}</Words>
              {task.cashPaise > 0 && <Words style={shared.strong}>{`Collect ${rupees(task.cashPaise)} in cash before you hand over.`}</Words>}
              <Field keyboardType="number-pad" label="Delivery code" maxLength={4} onChangeText={(text) => setCode(digits(text))} placeholder="4 digits from the customer" valid={code.length === 4} value={code} />
              <Button busy={busy} disabled={code.length !== 4} label="The customer has the bags" onPress={askCash} />
            </>
          )}
          <Problem text={error} />
        </Card>
      )}
      {isOver(delivery) && (
        <>
          {isCancelled(delivery) && task.bagCodes.length > 0 && <Card title="Do you still have bags?"><Words>Do not leave them anywhere. Ask our team where they go.</Words></Card>}
          <Button label="Done" onPress={deliveries.done} />
        </>
      )}

      <Card>
        <Stop hasNext label={delivery.store.name} place={delivery.store.address} />
        <Stop isDrop label={delivery.customer.name} place={delivery.dropAddress} />
        {task.rack !== '' && <Words>{`Rack ${task.rack}`}</Words>}
        {task.note !== '' && <Words>{`Note of the customer: ${task.note}`}</Words>}
        {!isOver(delivery) && (
          <View style={styles.buttons}>
            {task.shop.phone !== '' && <SmallButton icon={icons.phone} label="Call the shop" onPress={() => openLink(phoneLink(task.shop.phone))} />}
            {task.customer.phone !== null && <SmallButton icon={icons.phone} label="Call the customer" onPress={() => openLink(phoneLink(task.customer.phone!))} />}
          </View>
        )}
      </Card>

      <View style={styles.buttons}>
        <SmallButton icon={icons.headset} label="Get help" onPress={() => onOpen({ about: { business: 'laundry', id: task.orderId, number: task.number }, name: 'deliveryHelp' })} />
        {!isOver(delivery) && <SmallButton icon={icons.shield} label="Safety" onPress={onSafety} />}
        {step && task.failReason === '' && <SmallButton icon={icons.x} label="It does not work out" onPress={() => setFailing(true)} tone="danger" />}
        {canRelease(delivery) && <SmallButton icon={icons.x} label="Can't take this order" onPress={() => setLeaving(true)} tone="danger" />}
      </View>
      {isLeaving && canRelease(delivery) && <Leave onClose={() => setLeaving(false)} onLeave={(reason) => deliveries.release(reason)} />}
      {isFailing && (
        <Fail
          isCarrying={task.status === 'carrying'}
          onClose={() => setFailing(false)}
          onFail={async (reason, note) => {
            // With the bags the journey goes on, back to the shop. Without them the server plans a new attempt.
            if (task.status === 'carrying') {
              await deliveries.change(async (mine) => (await failLaundry(task, reason, note)) ?? mine)
              setFailing(false)
            } else await deliveries.leave(() => failLaundry(task, reason, note))
          }}
        />
      )}
    </Page>
  )
}

function Fail({ isCarrying, onFail, onClose }: { isCarrying: boolean; onFail: (reason: (typeof failReasons)[number], note: string) => Promise<void>; onClose: () => void }) {
  const { busy, error, run } = useAction()
  const [reason, setReason] = useState<(typeof failReasons)[number]>()
  const [note, setNote] = useState('')
  return (
    <Sheet onClose={onClose} title="What happened?">
      <Words>{isCarrying ? 'Call the customer first and wait ten minutes. Then bring the bags back: they stay with you until the shop has scanned them.' : 'Call first and wait ten minutes. We plan a new time with the customer.'}</Words>
      <Chips>{failReasons.map((id) => <Chip chosen={reason === id} disabled={busy} key={id} label={reasonNames[id]} onPress={() => setReason(id)} />)}</Chips>
      <TextBox label="What should our team know?" maxLength={300} onChangeText={setNote} value={note} />
      <Problem text={error} />
      <Button busy={busy} disabled={!reason} label={isCarrying ? 'Bring the bags back' : 'End this attempt'} onPress={() => void run(() => onFail(reason!, note.trim()))} />
    </Sheet>
  )
}

const leaveReasons = ['My vehicle has a problem', 'It is too far for me', 'I am not well', 'I cannot come']
function Leave({ onLeave, onClose }: { onLeave: (reason: string) => Promise<void>; onClose: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <Sheet onClose={onClose} title="Why can't you take it?">
      <Words>We ask another captain at once.</Words>
      <Chips>{leaveReasons.map((reason) => <Chip disabled={busy} key={reason} label={reason} onPress={() => void run(() => onLeave(reason))} />)}</Chips>
      <Problem text={error} />
      <Button disabled={busy} icon={icons.package} label="Keep this order" onPress={onClose} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  kind: { color: color.amber, fontSize: 14, fontWeight: '600' },
  pay: { alignItems: 'flex-end', backgroundColor: color.tint, borderRadius: 14, flexShrink: 1, padding: 11 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
})
