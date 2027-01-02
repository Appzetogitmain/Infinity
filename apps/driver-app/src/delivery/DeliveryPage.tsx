import { useState } from 'react'
import { Alert, Linking, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StreetMap } from '../StreetMap'
import type { Marker } from '../StreetMap'
import { rupees } from '../format'
import { JourneyPage } from '../modules/laundry/JourneyPage'
import { icons } from '../modules/mobility/icons'
import { Act, CodeBoxes, JobSheet, Line, Money, Person, QuietAct, RoundAct, RouteLine } from '../jobParts'
import { Chip, Chips, Problem, Sheet, Words } from '../parts'
import { Button } from '../ui'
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
  itemCount,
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
  const [smallFor, setSmallFor] = useState('')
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

  const toStore = goesToStore(delivery)
  const part = `${delivery.key} ${delivery.status}`
  const isSmall = step !== null && smallFor === part
  const address = toStore ? delivery.store.address : delivery.dropAddress
  const phone = toStore ? delivery.store.phone : delivery.customer.phone
  const who = toStore ? delivery.store.name : delivery.customer.name || 'Customer'
  const count = itemCount(delivery)
  const isDone = isOver(delivery)

  return (
    <>
      <JobSheet
        details={
          step && (
            <>
              <Line />
              <RouteLine
                stops={[
                  { address: delivery.store.address, name: delivery.store.name, ...callTo(`the ${store}`, toStore ? null : delivery.store.phone) },
                  { address: delivery.dropAddress, name: delivery.customer.name || 'Customer', ...callTo('the customer', toStore ? delivery.customer.phone : null) },
                ]}
              />
              {!isChecking && <Items delivery={delivery} />}
              {delivery.tipPaise > 0 && <Words>With a tip of {rupees(delivery.tipPaise)} for you</Words>}
              {canRelease(delivery) && <Act label="Can't take this order" onPress={() => setIsLeaving(true)} />}
            </>
          )
        }
        isSmall={isSmall}
        main={step ? <Act busy={busy} kind="main" label={step.label} onPress={go} /> : <Act kind="main" label="Done" onPress={deliveries.done} />}
        map={<StreetMap covered={insets.top} fit={fit} isFixed={!isSmall} markers={markers} style={styles.map} />}
        onRefresh={deliveries.refresh}
        onSmall={(next) => setSmallFor(next ? part : '')}
        {...(step && !isChecking ? { onWay: () => openLink(directions(target, address)) } : {})}
        part={part}
        quiet={
          <>
            {step && <QuietAct icon={icons.shield} label="Safety" onPress={onSafety} />}
            <QuietAct
              icon={icons.headset}
              label="Help"
              onPress={() => onOpen({ about: { business: delivery.business, id: delivery.id, number: delivery.number }, name: 'deliveryHelp' })}
            />
          </>
        }
        {...(step ? { steps: { done: partsDone(delivery), of: deliveryParts } } : {})}
        subtitle={step && !isChecking ? address : body}
        title={title}
      >
        <Problem text={deliveries.error} />
        {step?.needsCode && <CodeBoxes label="Delivery code" onChange={setCode} onDone={go} value={code} />}
        {step && (
          <Person name={who} what={`${label} ${delivery.number}, ${count} ${count === 1 ? 'item' : 'items'}`}>
            {phone !== null && phone !== '' && <RoundAct icon={icons.phone} label={toStore ? `Call the ${store}` : 'Call the customer'} onPress={() => openLink(phoneLink(phone))} />}
          </Person>
        )}
        {!toStore && !isDone && delivery.note !== '' && <Words>Note: {delivery.note}</Words>}
        {isCancelled(delivery) ? (
          <Words>If you have it with you, ask our team what to do with it.</Words>
        ) : (
          <Money
            left={{ label: cash ? 'Collect in cash' : cashTaken(delivery) ? 'Cash collected' : 'Paid online, take no cash', value: rupees(delivery.totalPaise) }}
            right={{ label: isDone ? 'You earned' : 'You earn', value: rupees(delivery.payPaise) }}
          />
        )}
        {isChecking && <Items delivery={delivery} onToggle={toggle} ticked={ticked} />}
        <Problem text={error} />
      </JobSheet>
      {isLeaving && canRelease(delivery) && <Release deliveries={deliveries} onClose={() => setIsLeaving(false)} />}
    </>
  )
}

/** A call button at the end of a place, when there is a number to add. */
const callTo = (who: string, phone: string | null) =>
  phone ? { side: <RoundAct icon={icons.phone} label={`Call ${who}`} onPress={() => openLink(phoneLink(phone))} /> } : {}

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

const styles = StyleSheet.create({ map: { flex: 1 } })
