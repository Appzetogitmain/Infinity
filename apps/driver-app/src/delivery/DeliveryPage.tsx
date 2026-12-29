import { useState } from 'react'
import { Alert, Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StreetMap } from '../StreetMap'
import type { Marker } from '../StreetMap'
import { rupees } from '../format'
import { JourneyPage } from '../modules/laundry/JourneyPage'
import { icons } from '../modules/mobility/icons'
import {
  Chip,
  Chips,
  Page,
  Problem,
  Progress,
  Sheet,
  SmallButton,
  Stop,
  Words,
  styles as shared,
} from '../parts'
import { Button, Card, Field, Label, color } from '../ui'
import { useAction } from '../useLoad'
import { Items } from './Items'
import {
  canRelease,
  cashDue,
  cashTaken,
  deliveryParts,
  describe,
  directions,
  goesToStore,
  isCancelled,
  isOver,
  names,
  nextStep,
  partsDone,
  phoneLink,
} from './model'
import type { Delivery, DeliveryRoute, Spot } from './model'
import type { Deliveries } from './useDelivery'

const openLink = (url: string) =>
  void Linking.openURL(url).catch(() => Alert.alert('Could not open this', 'Please try again.'))

const releaseReasons = [
  'My vehicle has a problem',
  'It is too far for me',
  'The wait is too long',
  'I am not well',
  'I cannot come',
]

export type DeliveryPageProps = {
  delivery: Delivery
  deliveries: Deliveries
  /** Where the driver is, and the picture of their vehicle. */
  place: Spot | undefined
  onOpen: (route: DeliveryRoute) => void
  onSafety: () => void
}

/** The delivery of now. Laundry has its own page: bags with labels, two kinds of journeys and a shop that scans. */
export function DeliveryPage(props: DeliveryPageProps) {
  const { task } = props.delivery
  return task ? <JourneyPage {...props} task={task} /> : <StoreDelivery {...props} />
}

/** Where to go, what to do next, and whom to call. */
function StoreDelivery({ delivery, deliveries, place, onOpen, onSafety }: DeliveryPageProps) {
  const insets = useSafeAreaInsets()
  const { title, body } = describe(delivery)
  const { label, store } = names[delivery.business]
  const step = nextStep(delivery)
  const { location } = delivery.store
  const target = goesToStore(delivery) ? location : delivery.drop
  const cash = cashDue(delivery)
  const { busy, error, run } = useAction()
  const [code, setCode] = useState('')
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => new Set())
  const [isLeaving, setIsLeaving] = useState(false)
  const isChecking = delivery.status === 'reached_pickup'

  const markers: Marker[] = []
  if (!isOver(delivery) && place) markers.push({ ...place, id: 'me', kind: 'me', vehicle: 'parcel' })
  if (location) markers.push({ ...location, id: 'store', kind: 'pickup' })
  markers.push({ ...delivery.drop, id: 'drop', kind: 'drop' })
  // On the way, only the next place matters.
  const fit = !isOver(delivery) && place && target ? [place, target] : markers

  const finish = () =>
    void run(async () => {
      if (!step) return
      try {
        await deliveries.move(step.to, step.needsCode ? code : undefined)
      } catch (e) {
        setCode('')
        throw e
      }
      setCode('')
    })
  const go = () => {
    if (!step) return
    if (step.needsCode && code.length < 4)
      return void run(async () => Promise.reject(new Error('Enter the 4-digit code.')))
    if (step.to === 'picked_up' && ticked.size < delivery.items.length) {
      return Alert.alert(
        'Did you get everything?',
        'Some items are not ticked. Check the bag before you leave.',
        [
          { style: 'cancel', text: 'Check again' },
          { onPress: finish, text: 'Yes, all is there' },
        ]
      )
    }
    if (step.to === 'delivered' && cash) {
      // Cash is easy to forget once the delivery is closed.
      return Alert.alert(
        `Did you get ${rupees(cash)} in cash?`,
        'The customer pays you now. This closes the delivery.',
        [
          { style: 'cancel', text: 'Not yet' },
          { onPress: finish, text: 'Yes, I have it' },
        ]
      )
    }
    finish()
  }
  const toggle = (line: number) =>
    setTicked((now) => {
      const next = new Set(now)
      if (!next.delete(line)) next.add(line)
      return next
    })

  return (
    <Page
      map={
        <StreetMap covered={insets.top} fit={fit} isFixed markers={markers} style={styles.map} />
      }
      onRefresh={deliveries.refresh}
      subtitle={body}
      title={title}
    >
      <Label style={styles.kind}>
        {label} delivery {delivery.number}
      </Label>
      <Problem text={deliveries.error} />
      {step && <Progress done={partsDone(delivery)} parts={deliveryParts} />}

      {!isCancelled(delivery) && (
        <Card>
          <View style={shared.line}>
            <View style={shared.fill}>
              <Label style={shared.muted}>
                {delivery.status === 'delivered' ? 'You earned' : 'You earn'}
              </Label>
              <Label style={shared.big}>{rupees(delivery.payPaise)}</Label>
            </View>
            <View style={styles.pay}>
              <Label style={shared.muted}>
                {cash ? 'Cash to collect' : cashTaken(delivery) ? 'Cash collected' : 'Paid online'}
              </Label>
              <Label style={shared.strong}>{rupees(delivery.totalPaise)}</Label>
            </View>
          </View>
          {delivery.tipPaise > 0 && (
            <Words>With a tip of {rupees(delivery.tipPaise)} for you.</Words>
          )}
          {!cash && !isOver(delivery) && <Words>Do not take money from the customer.</Words>}
        </Card>
      )}

      {step && (
        <Card>
          <SmallButton
            icon={icons.navigate}
            label="Show the way"
            onPress={() =>
              openLink(
                directions(
                  target,
                  goesToStore(delivery) ? delivery.store.address : delivery.dropAddress
                )
              )
            }
          />
          {step.needsCode && cash > 0 && (
            <Words style={shared.strong}>
              Collect {rupees(cash)} in cash before you hand over.
            </Words>
          )}
          {step.needsCode && (
            <Field
              keyboardType="number-pad"
              label="Delivery code"
              maxLength={4}
              onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
              placeholder="4 digits from the customer"
              valid={code.length === 4}
              value={code}
            />
          )}
          <Problem text={error} />
          <Button busy={busy} label={step.label} onPress={go} />
        </Card>
      )}
      {isOver(delivery) && (
        <>
          {isCancelled(delivery) && (
            <Card title="Do not deliver this order">
              <Words>If you have it with you, ask our team what to do with it.</Words>
            </Card>
          )}
          <Button label="Done" onPress={deliveries.done} />
        </>
      )}

      {isChecking && (
        <Card title="Check the items">
          <Items delivery={delivery} onToggle={toggle} ticked={ticked} />
        </Card>
      )}

      <Card>
        <Stop hasNext label={delivery.store.name} place={delivery.store.address} />
        <Stop isDrop label={delivery.customer.name || 'Customer'} place={delivery.dropAddress} />
        {delivery.note !== '' && <Words>Note of the customer: {delivery.note}</Words>}
        {!isOver(delivery) && (
          <View style={styles.buttons}>
            {delivery.store.phone !== '' && (
              <SmallButton
                icon={icons.phone}
                label={`Call the ${store}`}
                onPress={() => openLink(phoneLink(delivery.store.phone))}
              />
            )}
            {delivery.customer.phone !== null && (
              <SmallButton
                icon={icons.phone}
                label="Call the customer"
                onPress={() => openLink(phoneLink(delivery.customer.phone!))}
              />
            )}
          </View>
        )}
      </Card>

      {!isChecking && (
        <Card title="Items">
          <Items delivery={delivery} />
        </Card>
      )}

      <View style={styles.buttons}>
        <SmallButton
          icon={icons.headset}
          label="Get help"
          onPress={() =>
            onOpen({
              about: { business: delivery.business, id: delivery.id, number: delivery.number },
              name: 'deliveryHelp',
            })
          }
        />
        {!isOver(delivery) && <SmallButton icon={icons.shield} label="Safety" onPress={onSafety} />}
        {canRelease(delivery) && (
          <SmallButton
            icon={icons.x}
            label="Can't take this order"
            onPress={() => setIsLeaving(true)}
            tone="danger"
          />
        )}
      </View>
      {isLeaving && canRelease(delivery) && (
        <Release deliveries={deliveries} onClose={() => setIsLeaving(false)} />
      )}
    </Page>
  )
}

function Release({ deliveries, onClose }: { deliveries: Deliveries; onClose: () => void }) {
  const { busy, error, run } = useAction()
  return (
    <Sheet onClose={onClose} title="Why can't you take it?">
      <Words>We ask another driver at once.</Words>
      <Chips>
        {releaseReasons.map((reason) => (
          <Chip
            disabled={busy}
            key={reason}
            label={reason}
            onPress={() => void run(() => deliveries.release(reason))}
          />
        ))}
      </Chips>
      <Problem text={error} />
      <Button disabled={busy} icon={icons.package} label="Keep this order" onPress={onClose} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  kind: { color: color.amber, fontSize: 14, fontWeight: '600' },
  pay: {
    alignItems: 'flex-end',
    backgroundColor: color.tint,
    borderRadius: 14,
    flexShrink: 1,
    padding: 11,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
})
