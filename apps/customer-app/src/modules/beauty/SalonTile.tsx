import { StyleSheet, View } from 'react-native'
import type { SalonDto } from '@shared/contracts/beauty'
import { rupees } from '../../kit/format'
import { categoryNames } from './model'
import { Icon, Label, Photo, Press, categoryIcons, color, icons } from './parts'
import { useBeauty } from './store'

/** One salon of the grid on the first page. */
export function SalonTile({ salon }: { salon: SalonDto }) {
  const { open, saved, toggleSaved } = useBeauty()
  const on = saved.has(salon.id)
  const first = salon.categories[0]
  const isPink = salon.serves === 'women'
  const offer = Math.floor(salon.offerBps / 100)
  return (
    <View style={[styles.tile, !salon.isAcceptingBookings && styles.closed]}>
      <Press accessibilityLabel={`${salon.name}${salon.ratingCount ? `, ${salon.rating} stars` : ''}`} onPress={() => open({ id: salon.id, name: 'salon' })}>
        <Photo icon={icons.store} style={styles.photo} uri={salon.photos[0] ?? ''} />
        <View style={styles.rating}>
          {salon.ratingCount > 0 && <Icon size={11} source={icons.star} tint={color.star} />}
          <Label style={styles.ratingText}>{salon.ratingCount ? salon.rating.toFixed(1) : 'New'}</Label>
        </View>
        <View style={styles.about}>
          <View style={[styles.round, isPink && styles.pink]}>
            <Icon size={18} source={first ? categoryIcons[first] : icons.store} tint={isPink ? color.pinkInk : color.white} />
          </View>
          <View style={styles.names}>
            <Label adjustsFontSizeToFit={false} style={styles.name}>{salon.name}</Label>
            <Label adjustsFontSizeToFit={false} style={styles.kinds}>{salon.categories.slice(0, 3).map((one) => categoryNames[one]).join(' • ')}</Label>
          </View>
        </View>
        <View style={styles.end}>
          <Icon size={12} source={icons.pin} tint={color.sub} />
          <Label adjustsFontSizeToFit={false} style={styles.far}>{salon.distanceKm === null ? salon.area || salon.city : `${salon.distanceKm} km`}</Label>
          {salon.isAcceptingBookings && (offer > 0 || salon.fromPaise !== null) && (
            <View style={styles.offer}>
              {offer > 0 && <Icon size={11} source={icons.offer} tint="#C77A16" />}
              <Label style={styles.offerText}>{offer > 0 ? `Save up to ${offer}%` : `From ${rupees(salon.fromPaise!)}`}</Label>
            </View>
          )}
        </View>
      </Press>
      <Press accessibilityLabel={on ? `Remove ${salon.name} from your wishlist` : `Add ${salon.name} to your wishlist`} bounce hitSlop={8} onPress={() => void toggleSaved(salon.id)} style={styles.heart}>
        <Icon size={15} source={on ? icons.heartFull : icons.heart} tint={on ? color.red : color.navy} />
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { backgroundColor: color.white, borderRadius: 18, boxShadow: '0px 3px 10px #12152B12', width: '48.4%' },
  closed: { opacity: 0.6 },
  photo: { alignItems: 'center', aspectRatio: 1.62, backgroundColor: color.field, borderRadius: 18, justifyContent: 'center', width: '100%' },
  rating: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 10, flexDirection: 'row', gap: 4, left: 9, paddingHorizontal: 7, paddingVertical: 3, position: 'absolute', top: 9 },
  ratingText: { color: color.white, fontSize: 11, fontWeight: '700' },
  heart: { alignItems: 'center', backgroundColor: color.white, borderRadius: 14, height: 28, justifyContent: 'center', position: 'absolute', right: 9, top: 9, width: 28 },
  about: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 9, paddingTop: 9 },
  round: { alignItems: 'center', backgroundColor: color.deep, borderRadius: 19, height: 38, justifyContent: 'center', width: 38 },
  pink: { backgroundColor: color.pink },
  names: { flex: 1, gap: 2 },
  name: { color: color.text, fontSize: 13, fontWeight: '700' },
  kinds: { color: color.sub, fontSize: 11 },
  end: { alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 40, paddingHorizontal: 9 },
  far: { color: color.sub, flex: 1, fontSize: 11 },
  offer: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 9, flexDirection: 'row', gap: 3, paddingHorizontal: 6, paddingVertical: 4 },
  offerText: { color: color.brand, fontSize: 10, fontWeight: '700' },
})
