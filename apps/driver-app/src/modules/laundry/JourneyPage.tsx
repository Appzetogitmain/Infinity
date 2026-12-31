import { useState } from 'react'
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native'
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
import { Act, CodeBoxes, JobSheet, Line, Money, Person, QuietAct, RoundAct, RouteLine } from '../../jobParts'
import { Chip, Chips, Problem, Sheet, TextBox, Words, styles as shared } from '../../parts'
import { Button, Field, Icon, Label, color } from '../../ui'
import { useAction } from '../../useLoad'

const reasonNames: Record<(typeof failReasons)[number], string> = {
  cash_refused: 'Will not pay in cash', customer_absent: 'Nobody is there', other: 'Something else', package_damaged: 'A bag is damaged', shop_closed: 'The shop is closed', too_heavy: 'Too heavy or too many bags', vehicle: 'My vehicle broke down', wrong_address: 'The address is wrong',
}
const openLink = (url: string) => void Linking.openURL(url).catch(() => Alert.alert('Could not open this', 'Please try again.'))
/** An id for one handover. Sent again after a lost answer, it is saved once. */
const newId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => (letter === 'x' ? Math.floor(Math.random() * 16) : 8 + Math.floor(Math.random() * 4)).toString(16))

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
  const [smallFor, setSmallFor] = useState('')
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

  const isDone = isOver(delivery)
  const part = `${delivery.key} ${task.status} ${task.failReason}`
  const isSmall = step !== null && smallFor === part
  const address = toCustomer ? isPickup ? delivery.store.address : delivery.dropAddress : task.shop.address
  const who = toCustomer
    ? { call: 'Call the customer', name: task.customer.name || 'Customer', phone: task.customer.phone }
    : { call: 'Call the shop', name: task.shop.name, phone: task.shop.phone }
  const isOnWay = step === 'arrive' || task.status === 'carrying'
  const count = step === 'collect' ? labels.length : task.bags
  const countText = `${count} ${count === 1 ? 'bag' : 'bags'}`
  const kind = isPickup ? 'Pickup' : task.isUnprocessed ? 'Return without cleaning' : 'Return'
  const codes = task.bagCodes.join(', ')

  const main = () => {
    if (step === 'arrive')
      return <Act busy={busy} kind="main" label={isPickup ? 'I have reached the customer' : 'I have reached the shop'} onPress={() => change(() => moveLaundry(task, { to: 'arrived' }))} />
    if (step === 'collect') return <Act busy={busy} disabled={code.length !== 4} kind="main" label={`I have ${countText}`} onPress={collect} />
    if (step === 'hand-over') return <Act busy={busy} disabled={code.length !== 4} kind="main" label="The customer has the bags" onPress={askCash} />
    if (step === 'wait') return <ShopScans isIn={isPickup || task.failReason !== ''} />
    return <Act kind="main" label="Done" onPress={deliveries.done} />
  }

  return (
    <>
      <JobSheet
        details={
          step && (
            <>
              <Line />
              <RouteLine
                stops={[
                  { address: delivery.store.address, name: delivery.store.name, ...callTo(isPickup ? 'the customer' : 'the shop', isPickup !== toCustomer ? delivery.store.phone : null) },
                  { address: delivery.dropAddress, name: delivery.customer.name, ...callTo(isPickup ? 'the shop' : 'the customer', isPickup === toCustomer ? delivery.customer.phone : null) },
                ]}
              />
              {task.failReason === '' && <Act label="Report a problem" onPress={() => setFailing(true)} />}
              {canRelease(delivery) && <Act label="Can't take this order" onPress={() => setLeaving(true)} />}
            </>
          )
        }
        isSmall={isSmall}
        main={main()}
        map={<StreetMap covered={insets.top} fit={fit} isFixed={!isSmall} markers={markers} style={styles.map} />}
        onRefresh={deliveries.refresh}
        onSmall={(next) => setSmallFor(next ? part : '')}
        {...(step && isOnWay ? { onWay: () => openLink(directions(target, address)) } : {})}
        part={part}
        quiet={
          <>
            {step && <QuietAct icon={icons.shield} label="Safety" onPress={onSafety} />}
            <QuietAct icon={icons.headset} label="Help" onPress={() => onOpen({ about: { business: 'laundry', id: task.orderId, number: task.number }, name: 'deliveryHelp' })} />
          </>
        }
        {...(step ? { steps: { done: laundryDone(task), of: laundryParts[task.leg] } } : {})}
        subtitle={step && isOnWay ? address : body}
        title={title}
      >
        <Problem text={deliveries.error} />
        {task.failReason !== '' && !isDone && <Words>Not delivered: {task.failReason}. You have the bags until the shop has scanned each one.</Words>}
        {(step === 'collect' || step === 'hand-over') && (
          <CodeBoxes label={step === 'collect' ? 'Pickup code' : 'Delivery code'} onChange={setCode} onDone={() => undefined} value={code} />
        )}
        {step === 'collect' && <BagCount bags={bags} labels={labels} onBags={setBags} onTyped={setTyped} typed={typed} />}
        <Problem text={error} />
        {step && (
          <Person name={who.name} what={`${kind} ${task.number}, ${countText}`}>
            {!!who.phone && <RoundAct icon={icons.phone} label={who.call} onPress={() => openLink(phoneLink(who.phone!))} />}
          </Person>
        )}
        {step && !isPickup && !toCustomer && task.failReason === '' && task.rack !== '' && <Words>The bags are on rack {task.rack}</Words>}
        {step && task.status !== 'assigned' && codes !== '' && <Words>Bags: {codes}</Words>}
        {step && toCustomer && task.note !== '' && <Words>Note: {task.note}</Words>}
        {step === 'collect' && <Words>{task.cashPaise ? 'Do not open closed bags' : 'Do not open closed bags, take money or name a price'}</Words>}
        {step === 'hand-over' && !task.cashPaise && <Words>Do not take money or name a price</Words>}
        {step === 'hand-over' && <Words>Never leave the bags with a neighbour</Words>}
        {isCancelled(delivery) ? (
          task.bagCodes.length > 0 && <Words>Do you still have bags? Do not leave them anywhere. Ask our team where they go.</Words>
        ) : step === 'collect' && !task.cashPaise ? null : (
          <Money
            left={
              task.cashPaise
                ? { label: isDone ? 'Cash collected' : 'Collect in cash', value: rupees(task.cashPaise) }
                : isDone
                  ? { label: 'Bags', value: String(task.bags) }
                  : { label: 'Cash to collect', value: 'None' }
            }
            right={{ label: isDone ? 'You earned' : 'You earn', value: rupees(task.payPaise) }}
          />
        )}
      </JobSheet>
      {isLeaving && canRelease(delivery) && <Leave onClose={() => setLeaving(false)} onLeave={(reason) => deliveries.release(reason)} />}
      {isFailing && step && (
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
    </>
  )
}

/** A call button at the end of a place, when there is a number to add. */
const callTo = (who: string, phone: string | null) =>
  phone ? { side: <RoundAct icon={icons.phone} label={`Call ${who}`} onPress={() => openLink(phoneLink(phone))} /> } : {}

/** Stands where the button is while the shop has to act: the captain cannot confirm for it. */
function ShopScans({ isIn }: { isIn: boolean }) {
  return (
    <View accessible style={styles.wait}>
      <Icon size={20} source={icons.clock} tint={color.textMuted} />
      <View style={shared.fill}>
        <Label style={styles.strong}>{isIn ? 'The shop scans each bag in' : 'The shop scans each bag out to you'}</Label>
        <Label style={shared.muted}>This page goes on by itself</Label>
      </View>
    </View>
  )
}

/** How many bags the captain takes, and the label of each. Reusable bags have numbers of their own. */
function BagCount({ bags, labels, typed, onBags, onTyped }: { bags: number; labels: string[]; typed: string; onBags: (bags: number) => void; onTyped: (typed: string) => void }) {
  const [hasNumbers, setHasNumbers] = useState(typed !== '')
  const names = labels.length > 2 ? `${labels[0]} to ${labels.at(-1)}` : labels.join(' and ')
  return (
    <View style={styles.bags}>
      <View style={styles.bagRow}>
        <View style={shared.fill}>
          <Label accessibilityLiveRegion="polite" style={styles.strong}>
            {labels.length} {labels.length === 1 ? 'bag' : 'bags'}
          </Label>
          <Label style={shared.muted}>{hasNumbers && typed.trim() ? labels.join(', ') : `Label ${labels.length === 1 ? 'it' : 'them'} ${names}`}</Label>
        </View>
        {!hasNumbers && (
          <>
            <RoundAct icon={icons.minus} label="One bag less" onPress={() => onBags(Math.max(1, bags - 1))} />
            <RoundAct icon={icons.plus} label="One bag more" onPress={() => onBags(Math.min(30, bags + 1))} />
          </>
        )}
      </View>
      {hasNumbers && (
        <Field autoCapitalize="characters" autoCorrect={false} label="Numbers on the bags" maxLength={200} onChangeText={onTyped} placeholder="BAG17, BAG18" valid={false} value={typed} />
      )}
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => {
          setHasNumbers(!hasNumbers)
          onTyped('')
        }}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Label style={styles.link}>{hasNumbers ? 'Use new labels' : 'The bags have their own numbers'}</Label>
      </Pressable>
    </View>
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
  pressed: { opacity: 0.6 },
  strong: { color: color.text, fontSize: 15, fontWeight: '600', lineHeight: 22 },
  wait: { alignItems: 'center', backgroundColor: color.page, borderRadius: 12, flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 8 },
  bags: { gap: 8 },
  bagRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 44 },
  link: { color: color.amber, fontSize: 14, fontWeight: '500' },
})
