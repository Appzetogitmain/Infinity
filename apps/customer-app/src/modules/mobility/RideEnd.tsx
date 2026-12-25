import { useState } from 'react'
import { Linking, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { RideDto } from '@shared/contracts/mobility'
import { Button, Icon, Label, color, themed } from '../../ui'
import { Rating, TripCard } from './Ride'
import type { RideProps } from './Ride'
import { CancelSheet } from './RideActions'
import { useBalance } from './booking'
import { billOf, describe, distance, duration, isBusy, mustPay, payWords, rupees, showDate } from './model'
import { Avatar, Bill, Chip, Chips, Field, Header, IconButton, Plate, Row, Side, TextLink, Way, Words, box, icons, text } from './parts'
import { payFromBalance, payOnline } from './pay'
import { useTaxi } from './store'
import type { Route } from './store'
import { useAction } from './useLoad'

const tips = [0, 1000, 2000, 5000]

/** The page to book the same trip again. Parcels and outstation trips have their own. */
function againOf({ service, drop, stops, vehicleTypeId }: RideDto): Route {
  if (service !== 'ride') return { name: service }
  return { drop, name: 'book', stops, ...(vehicleTypeId ? { vehicleTypeId } : {}) }
}

const NeedHelp = ({ id }: { id: string }) => {
  const { open } = useTaxi()
  return (
    <View style={styles.middle}>
      <TextLink label="Need help with this ride?" onPress={() => open({ name: 'askHelp', rideId: id })} />
    </View>
  )
}

/** A ride for later: when, where, and cancelling it. No map and no driver yet. */
export function Scheduled({ ride, busy, change }: RideProps) {
  const { back } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const [isCancelling, setIsCancelling] = useState(false)
  return (
    <>
      <Header onBack={back} title={ride.parcel ? 'Scheduled parcel' : 'Scheduled ride'} />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <View style={box.card}>
          <Label style={text.small}>Pickup time</Label>
          <View style={box.row}>
            <Icon size={20} source={icons.clock} tint={color.brand} />
            <Label style={text.title}>{showDate(ride.scheduledFor)}</Label>
          </View>
          <Words>We start finding your driver about 10 minutes before. Open this page then to follow the search.</Words>
        </View>
        <TripCard ride={ride} />
        {ride.cancelNowPaise !== null && (
          <View style={box.row}>
            <Side icon={icons.close} label={ride.parcel ? 'Cancel parcel' : 'Cancel ride'} onPress={() => setIsCancelling(true)} tint={color.red} />
          </View>
        )}
        <NeedHelp id={ride.id} />
      </ScrollView>
      {isCancelling && <CancelSheet busy={busy} change={change} onClose={() => setIsCancelling(false)} ride={ride} />}
    </>
  )
}

/** Nobody took the ride, or someone cancelled it. */
export function Ended({ ride }: { ride: RideDto }) {
  const { back, open, reset } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const { title, body } = describe(ride)
  const nobody = isBusy(ride)
  return (
    <>
      <Header onBack={back} title="Ride details" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <View accessibilityLiveRegion="polite" style={styles.hero}>
          <View style={[styles.halo, nobody ? styles.haloQuiet : styles.haloBad]}>
            <Icon size={34} source={nobody ? icons.info : icons.close} tint={nobody ? color.brand : color.red} />
          </View>
          <Label style={styles.heroTitle}>{title}</Label>
          <Words style={styles.heroText}>{body}</Words>
          {!nobody && ride.cancelReason !== '' && <Words style={styles.heroText}>{ride.cancelReason}</Words>}
        </View>
        <View style={box.card}>
          <Way drop={ride.drop} names={['Pickup', 'Drop']} pickup={ride.pickup} stops={ride.stops} />
        </View>
        <Button label={nobody ? 'Try again' : 'Book again'} onPress={() => reset(againOf(ride))} />
        <Row icon={icons.history} onPress={() => open({ name: 'trips' })} title="See all my trips" />
        <NeedHelp id={ride.id} />
      </ScrollView>
    </>
  )
}

/** The bill, the driver, stars and booking it again. */
export function Completed({ ride, busy, change, reload }: RideProps) {
  const { back, fromBalance, reset } = useTaxi()
  const { top, bottom } = useSafeAreaInsets()
  const { driver, parcel } = ride
  const isOpen = mustPay(ride)
  const facts = [
    { icon: icons.route, words: distance(ride.distanceMeters) },
    { icon: icons.clock, words: duration(ride.durationMinutes) },
    { icon: icons.calendar, words: showDate(ride.scheduledFor) },
  ]
  return (
    <View style={styles.page}>
      <View style={styles.wash} />
      <View style={[styles.bar, { paddingTop: top + 8 }]}>
        <IconButton icon={icons.chevron} label="Back" onPress={back} style={styles.back} />
        <Label accessibilityRole="header" style={styles.barTitle}>
          Ride details
        </Label>
        <View style={styles.backRoom} />
      </View>
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <View style={[styles.halo, styles.haloGood]}>
            {dashes.map((dash, i) => (
              <View key={i} style={[styles.dash, dash]} />
            ))}
            <View style={styles.tick}>
              <Icon size={30} source={icons.check} tint={color.white} />
            </View>
          </View>
          <Label style={styles.heroTitle}>{parcel ? 'Parcel delivered' : 'Ride completed'}</Label>
          <Label style={styles.total}>{rupees(ride.totalPaise)}</Label>
          <View style={styles.paid}>
            <Label style={styles.paidText}>
              {isOpen ? 'Payment due' : ride.paymentMethod === 'cash' ? 'Paid in cash' : 'Paid'} · Thanks for riding with us
            </Label>
          </View>
        </View>

        {isOpen && <Pay change={change} key={ride.tipPaise} reload={reload} ride={ride} />}

        <View style={styles.facts}>
          {facts.map(({ icon, words }) => (
            <View key={words} style={styles.fact}>
              <Icon size={15} source={icon} tint={color.text} />
              <Label style={styles.factText}>{words}</Label>
            </View>
          ))}
        </View>

        {driver && (
          <View style={[box.card, box.row]}>
            <Avatar name={driver.name} />
            <View style={box.fill}>
              <View style={[box.row, styles.name]}>
                <Label style={text.strong}>{driver.name}</Label>
                {driver.rating !== null && <Rating value={driver.rating} />}
              </View>
              <Plate>{driver.vehicleNumber}</Plate>
            </View>
            <IconButton icon={icons.phone} label={`Call ${driver.name}`} onPress={() => void Linking.openURL(`tel:+91${driver.phone}`)} />
          </View>
        )}

        <View style={box.card}>
          <Section icon={icons.route} title="Trip details" />
          <Way drop={ride.drop} names={['Pickup', 'Drop']} pickup={ride.pickup} stops={ride.stops} />
          {ride.outstation?.returnAt && (
            <Words>
              Back {showDate(ride.outstation.returnAt)}, {ride.outstation.days} {ride.outstation.days === 1 ? 'day' : 'days'}
            </Words>
          )}
          {parcel && (
            <Words>
              {parcel.goods} {parcel.weight}. For {parcel.receiverName}, {parcel.receiverPhone}. The {parcel.payer} paid.
            </Words>
          )}
        </View>

        <View>
          <Bill lines={billOf(ride)} name="Fare breakdown" total={isOpen ? 'To pay' : 'Total'} totalPaise={ride.totalPaise} />
          <Words style={styles.way}>{payWords[ride.paymentMethod === 'cash' ? 'cash' : fromBalance.includes(ride.id) ? 'wallet' : 'online']}</Words>
        </View>

        {driver && <Rate busy={busy} change={change} ride={ride} />}
        <Button label="Book again" onPress={() => reset(againOf(ride))} />
        <NeedHelp id={ride.id} />
      </ScrollView>
    </View>
  )
}

const Section = ({ icon, title }: { icon: number; title: string }) => (
  <View style={box.row}>
    <Icon size={18} source={icon} tint={color.brand} />
    <Label style={text.strong}>{title}</Label>
  </View>
)

/** For a ride that is paid online and still open. What was chosen at the booking comes first. */
function Pay({ ride, change, reload }: Omit<RideProps, 'busy'>) {
  const { fromBalance, say, user } = useTaxi()
  const balancePaise = useBalance() ?? 0
  const { busy, error, run } = useAction()
  const pay = (how: () => Promise<unknown>) =>
    void run(async () => {
      try {
        await how()
        say('Payment received. Thank you!')
      } finally {
        await reload()
      }
    })
  const hasEnough = balancePaise >= ride.totalPaise
  const isFirst = hasEnough && fromBalance.includes(ride.id)
  const amount = rupees(ride.totalPaise)
  const online = () => pay(() => payOnline(ride.id, user.phone))
  const balance = () => pay(() => payFromBalance(ride.id))
  return (
    <View style={[box.card, styles.pay]}>
      <Label style={text.title}>Pay for this ride</Label>
      <Words>{isFirst ? `You chose your wallet. It has ${rupees(balancePaise)}.` : `Pay ${amount} by UPI, card or netbanking.`}</Words>
      <Label style={text.strong}>Tip your driver</Label>
      <Chips>
        {tips.map((tipPaise) => (
          <Chip key={tipPaise} label={tipPaise ? rupees(tipPaise) : 'No tip'} on={tipPaise === ride.tipPaise} onPress={() => void change('tip', { tipPaise })} />
        ))}
      </Chips>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} label={isFirst ? `Pay ${amount} from my wallet` : `Pay ${amount}`} onPress={isFirst ? balance : online} />
      {isFirst ? (
        <Row icon={icons.card} onPress={() => !busy && online()} title="Pay by UPI or card instead" />
      ) : (
        hasEnough && <Row body={`You have ${rupees(balancePaise)}`} icon={icons.wallet} onPress={() => !busy && balance()} title="Pay from my wallet" />
      )}
      <Words>Payment does not work? Pay the driver in cash, and they mark it as paid.</Words>
    </View>
  )
}

function Rate({ ride, busy, change }: Omit<RideProps, 'reload'>) {
  const [chosen, setChosen] = useState(0)
  const [review, setReview] = useState('')
  const isDone = ride.rating !== null
  const rating = ride.rating ?? chosen
  return (
    <View style={[box.card, styles.rate]}>
      <View>
        <Words style={text.strong}>{isDone ? 'Thanks for rating!' : 'How was your ride?'}</Words>
        <Words style={text.small}>Your feedback helps us improve</Words>
      </View>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((stars) => (
          <Pressable
            accessibilityLabel={`${stars} of 5 stars`}
            accessibilityRole="button"
            accessibilityState={{ disabled: isDone, selected: stars <= rating }}
            disabled={isDone}
            key={stars}
            onPress={() => setChosen(stars)}
            style={styles.star}
          >
            <Icon size={30} source={stars <= rating ? icons.starred : icons.star} tint={stars <= rating ? '#F0A500' : color.textMuted} />
          </Pressable>
        ))}
      </View>
      {!isDone && chosen > 0 && (
        <>
          <Field label="Tell us more (optional)" maxLength={500} multiline onChangeText={setReview} value={review} />
          <Button busy={busy} icon={icons.check} label="Send" onPress={() => void change('rating', { rating: chosen, review: review.trim() }, 'Thanks for rating!')} />
        </>
      )}
    </View>
  )
}

const dashes = [
  { backgroundColor: '#12A567', left: 6, top: 10, transform: [{ rotate: '-30deg' }] },
  { backgroundColor: '#F0A500', left: 40, top: 4, transform: [{ rotate: '20deg' }] },
  { backgroundColor: '#F0A500', right: 2, top: 26, transform: [{ rotate: '-70deg' }] },
  { backgroundColor: '#12A567', right: 22, top: 4, transform: [{ rotate: '40deg' }] },
]

const styles = themed(() => ({
  page: { flex: 1 },
  wash: { experimental_backgroundImage: `linear-gradient(180deg, #D3F3E3 0%, ${color.page} 100%)`, height: 340, left: 0, position: 'absolute', right: 0, top: 0 },
  bar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 4, paddingHorizontal: 12 },
  back: { backgroundColor: 'transparent', transform: [{ rotate: '90deg' }] },
  backRoom: { width: 40 },
  barTitle: { color: color.text, fontSize: 16.5, fontWeight: '700' },
  middle: { alignItems: 'center', paddingVertical: 6 },
  hero: { alignItems: 'center', gap: 4 },
  halo: { alignItems: 'center', borderRadius: 44, height: 88, justifyContent: 'center', marginBottom: 6, width: 88 },
  haloGood: { backgroundColor: '#12A56726' },
  haloBad: { backgroundColor: '#FDEBED' },
  haloQuiet: { backgroundColor: color.field },
  dash: { borderRadius: 2, height: 3, position: 'absolute', width: 12 },
  tick: { alignItems: 'center', backgroundColor: color.success, borderRadius: 30, height: 60, justifyContent: 'center', width: 60 },
  heroTitle: { color: color.text, fontSize: 18, fontWeight: '800' },
  heroText: { textAlign: 'center' },
  total: { color: color.text, fontSize: 36, fontWeight: '800' },
  paid: { backgroundColor: '#12A56726', borderRadius: 16, justifyContent: 'center', marginTop: 4, minHeight: 32, paddingHorizontal: 14 },
  paidText: { color: color.text, fontSize: 12.5, fontWeight: '600' },
  pay: { borderColor: color.brand, borderWidth: 1.5 },
  facts: { backgroundColor: color.field, borderRadius: 24, flexDirection: 'row', gap: 6, minHeight: 46, paddingHorizontal: 12 },
  fact: { alignItems: 'center', flexDirection: 'row', flexGrow: 1, flexShrink: 1, gap: 5, justifyContent: 'center' },
  factText: { color: color.text, flexShrink: 1, fontSize: 12.5, fontWeight: '600' },
  name: { marginBottom: 4 },
  way: { marginTop: 6, textAlign: 'center' },
  rate: { backgroundColor: color.field },
  stars: { flexDirection: 'row', gap: 6, justifyContent: 'center' },
  star: { alignItems: 'center', height: 48, justifyContent: 'center', width: 48 },
}))
