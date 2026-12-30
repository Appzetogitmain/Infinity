import { StyleSheet, View } from 'react-native'
import { offerKindNames } from '@shared/contracts/healthcare'
import type { DoctorDto, OfferDto, PlaceDto } from '@shared/contracts/healthcare'
import { rupees } from '../../kit/format'
import { Icon, Label } from '../../ui'
import { experienceOf, showMinutes } from './model'
import { Face, Photo, Press, Words, box, color, icons, text, useSmall } from './parts'
import { useHealthcare } from './store'

const Where = ({ place, withName = true }: { place: PlaceDto; withName?: boolean }) => (
  <View style={[styles.line, styles.where]}>
    <Icon size={13} source={icons.pin} tint={color.sub} />
    <Words style={[text.small, box.fill]}>
      {[withName && place.name, place.area || place.city].filter(Boolean).join(', ')}{place.distanceKm === null ? '' : ` (${place.distanceKm} km)`}
    </Words>
  </View>
)
/** Nothing until somebody has rated. */
const Rating = ({ of: { rating, ratingCount } }: { of: Pick<DoctorDto, 'rating' | 'ratingCount'> }) =>
  ratingCount > 0 && (
    <View accessibilityLabel={`${rating.toFixed(1)} of 5, ${ratingCount} ratings`} accessible style={styles.line}>
      <Icon size={13} source={icons.star} tint="#E8960C" />
      <Label style={styles.rating}>{rating.toFixed(1)}</Label>
      <Label style={text.small}>({ratingCount})</Label>
    </View>
  )
/** What a tap on the card does. The whole card opens, so this is not a button of its own. */
const Action = ({ isOpen }: { isOpen: boolean }) =>
  isOpen ? <View style={styles.action}><Label style={styles.actionText}>Book</Label></View> : <Words style={text.small}>No bookings now</Words>

export function DoctorCard({ doctor, online = false }: { doctor: DoctorDto; online?: boolean }) {
  const { nameOf, open } = useHealthcare()
  const fee = online ? doctor.onlineFeePaise : doctor.feePaise
  const special = doctor.specialties.map(nameOf).join(', ')
  const isSmall = useSmall()
  const price = (
    <>
      <Label style={styles.price}>{fee ? rupees(fee) : 'Free'}</Label>
      <Action isOpen={doctor.place.isTakingBookings} />
    </>
  )
  return (
    <Press accessibilityLabel={`${doctor.name}, ${special}`} onPress={() => open({ id: doctor.id, name: 'doctor', online })} style={[box.card, styles.soft]}>
      <View style={styles.top}>
        <Face photo={doctor.photo} size={72} />
        <View style={styles.words}>
          <Words style={styles.name}>{doctor.name}</Words>
          <Words style={styles.special}>{special}</Words>
          <Words style={text.small}>{doctor.qualification}</Words>
          <Words style={text.small}>{experienceOf(doctor.experienceYears)}</Words>
          <Where place={doctor.place} />
          <Rating of={doctor} />
        </View>
        {!isSmall && <View style={styles.end}>{price}</View>}
      </View>
      {isSmall && <View style={box.between}>{price}</View>}
    </Press>
  )
}

/** `isTile`: one of a row that scrolls sideways. */
export function PlaceCard({ place, isTile = false }: { place: PlaceDto; isTile?: boolean }) {
  const { nameOf, open } = useHealthcare()
  return (
    <Press accessibilityLabel={place.name} onPress={() => open({ id: place.id, name: 'place' })} style={[box.card, styles.soft, isTile && styles.placeTile]}>
      <Photo icon={icons[place.kind]} style={styles.cover} uri={place.photos[0] ?? ''} />
      <Words style={styles.name}>{place.name}</Words>
      {place.specialties.length > 0 && <Words style={text.small}>{place.specialties.slice(0, 2).map(nameOf).join(', ')}{place.specialties.length > 2 ? ` and ${place.specialties.length - 2} more` : ''}</Words>}
      <Where place={place} withName={false} />
    </Press>
  )
}

/** How many tests the card names. The page of the package has all. */
const SHOWN_TESTS = 3
export function OfferCard({ offer, isTile = false }: { offer: OfferDto; isTile?: boolean }) {
  const { open } = useHealthcare()
  const { tests } = offer
  return (
    <Press accessibilityLabel={`${offer.name}, ${offer.place.name}`} onPress={() => open({ id: offer.id, name: 'offer' })} style={[box.card, styles.soft, isTile && styles.offerTile]}>
      <Words style={styles.name}>{offer.name}</Words>
      {offer.kind === 'checkup' ? (
        <View style={styles.tests}>
          {tests.slice(0, SHOWN_TESTS).map((test) => (
            <View key={test} style={styles.line}><Icon size={13} source={icons.check} tint={color.brand} /><Words style={text.body}>{test}</Words></View>
          ))}
          {tests.length > SHOWN_TESTS && <Words style={styles.special}>and {tests.length - SHOWN_TESTS} more tests</Words>}
        </View>
      ) : <Words>{offerKindNames[offer.kind]}, {showMinutes(offer.minutes)}</Words>}
      <Where place={offer.place} />
      <Rating of={offer} />
      <View style={[box.between, styles.bottom]}>
        <Label style={styles.price}>{rupees(offer.pricePaise)}</Label>
        <Action isOpen={offer.place.isTakingBookings} />
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  soft: { borderWidth: 0, boxShadow: '0px 6px 18px #0B47B814', gap: 6 },
  top: { flexDirection: 'row', gap: 12 },
  words: { flex: 1, gap: 3 },
  end: { alignItems: 'flex-end', justifyContent: 'space-between', maxWidth: 92 },
  name: { color: color.text, fontSize: 16, fontWeight: '700', lineHeight: 21 },
  special: { color: color.brand, fontSize: 13, fontWeight: '600' },
  line: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  where: { alignItems: 'flex-start' },
  rating: { color: color.text, fontSize: 13, fontWeight: '700' },
  price: { color: color.text, fontSize: 17, fontWeight: '800' },
  action: { backgroundColor: color.brand, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 9 },
  actionText: { color: color.white, fontSize: 14, fontWeight: '700' },
  cover: { borderRadius: 16, height: 138, width: '100%' },
  placeTile: { width: 264 },
  offerTile: { width: 258 },
  tests: { flexGrow: 1, gap: 5, paddingVertical: 4 },
  bottom: { marginTop: 6 },
})
