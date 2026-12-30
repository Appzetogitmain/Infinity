import { StyleSheet, View } from 'react-native'
import { offerKindNames } from '@shared/contracts/healthcare'
import type { DoctorDto, OfferDto, PlaceDto } from '@shared/contracts/healthcare'
import { rupees } from '../../kit/format'
import { Label } from '../../ui'
import { experienceOf, ratingOf, showMinutes } from './model'
import { Photo, Press, Words, box, color, icons, text } from './parts'
import { useHealthcare } from './store'

const distance = ({ distanceKm }: PlaceDto) => (distanceKm === null ? '' : `${distanceKm} km`)
const near = (place: PlaceDto) => [place.name, place.area || place.city, distance(place)].filter(Boolean).join(' · ')

const Badge = ({ label }: { label: string }) => <View style={styles.badge}><Label style={styles.badgeText}>{label}</Label></View>
/** The price, and what a tap on the card does. The whole card opens, so this is not a button of its own. */
const Price = ({ price, action }: { price: string; action: string }) => (
  <View style={[box.between, styles.bottom]}>
    <Label style={styles.price}>{price}</Label>
    <View style={[styles.action, !action && styles.closed]}><Label style={[styles.actionText, !action && styles.closedText]}>{action || 'No bookings now'}</Label></View>
  </View>
)

export function DoctorCard({ doctor, online = false }: { doctor: DoctorDto; online?: boolean }) {
  const { nameOf, open } = useHealthcare()
  const fee = online ? doctor.onlineFeePaise : doctor.feePaise
  const special = doctor.specialties.map(nameOf).join(', ')
  return (
    <Press accessibilityLabel={`${doctor.name}, ${special}`} onPress={() => open({ id: doctor.id, name: 'doctor', online })} style={box.card}>
      <View style={styles.top}>
        <Photo style={styles.photo} uri={doctor.photo} />
        <View style={styles.words}>
          <View style={box.between}>
            <Words style={[text.strong, styles.name]}>{doctor.name}</Words>
            <Badge label={ratingOf(doctor)} />
          </View>
          <Words style={styles.special}>{special}</Words>
          <Words style={text.small}>{doctor.qualification} · {experienceOf(doctor.experienceYears)}</Words>
          <Words style={text.small}>{near(doctor.place)}</Words>
        </View>
      </View>
      <Price action={doctor.place.isTakingBookings ? 'Book' : ''} price={fee ? rupees(fee) : 'Free'} />
    </Press>
  )
}

/** `isTile`: one of a row that scrolls sideways. */
export function PlaceCard({ place, isTile = false }: { place: PlaceDto; isTile?: boolean }) {
  const { nameOf, open } = useHealthcare()
  return (
    <Press accessibilityLabel={place.name} onPress={() => open({ id: place.id, name: 'place' })} style={[box.card, isTile && styles.tile]}>
      <Photo icon={icons[place.kind]} style={styles.cover} uri={place.photos[0] ?? ''} />
      <View style={box.between}>
        <Words style={[text.strong, styles.name]}>{place.name}</Words>
        <Badge label={place.kind === 'hospital' ? 'Hospital' : 'Clinic'} />
      </View>
      <Words style={text.small}>{[place.area || place.city, distance(place)].filter(Boolean).join(' · ')}</Words>
      {place.specialties.length > 0 && <Words style={styles.special}>{place.specialties.slice(0, 3).map(nameOf).join(', ')}{place.specialties.length > 3 ? ` +${place.specialties.length - 3}` : ''}</Words>}
    </Press>
  )
}

export function OfferCard({ offer, isTile = false }: { offer: OfferDto; isTile?: boolean }) {
  const { open } = useHealthcare()
  const { tests } = offer
  return (
    <Press accessibilityLabel={`${offer.name}, ${offer.place.name}`} onPress={() => open({ id: offer.id, name: 'offer' })} style={[box.card, isTile && styles.tile]}>
      <View style={box.between}>
        <Badge label={offer.kind === 'checkup' ? `${tests.length} ${tests.length === 1 ? 'test' : 'tests'}` : showMinutes(offer.minutes)} />
        <Words style={text.small}>{ratingOf(offer)}</Words>
      </View>
      <Words style={[text.strong, styles.name]}>{offer.name}</Words>
      <Words style={[text.small, styles.grow]}>{offer.kind === 'checkup' ? `${tests.slice(0, 4).join(', ')}${tests.length > 4 ? '…' : ''}` : offerKindNames[offer.kind]}</Words>
      <Words style={text.small}>{near(offer.place)}</Words>
      <Price action={offer.place.isTakingBookings ? 'Book' : ''} price={rupees(offer.pricePaise)} />
    </Press>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', gap: 12 },
  photo: { borderRadius: 18, height: 80, width: 80 },
  cover: { borderRadius: 16, height: 116, width: '100%' },
  tile: { width: 264 },
  words: { flex: 1, gap: 2 },
  name: { flex: 1, fontSize: 15 },
  grow: { flexGrow: 1 },
  special: { color: color.brand, fontSize: 12.5, fontWeight: '600' },
  badge: { backgroundColor: color.tint, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  badgeText: { color: color.dark, fontSize: 11, fontWeight: '700' },
  bottom: { borderTopColor: color.line, borderTopWidth: 1, paddingTop: 10 },
  price: { color: color.text, fontSize: 17, fontWeight: '800' },
  action: { backgroundColor: color.brand, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 8 },
  actionText: { color: color.white, fontSize: 13, fontWeight: '700' },
  closed: { backgroundColor: color.tint },
  closedText: { color: color.dark },
})
