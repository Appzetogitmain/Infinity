import { View } from 'react-native'
import type { SalonDto } from '@shared/contracts/beauty'
import { rupees } from '../../kit/format'
import { servesNames } from './model'
import { Icon, IconButton, Photo, Press, Words, box, color, icons, text, themed } from './parts'
import { useBeauty } from './store'

export function Rating({ salon }: { salon: Pick<SalonDto, 'rating' | 'ratingCount'> }) {
  if (!salon.ratingCount) return <Words style={text.small}>New</Words>
  return (
    <View accessibilityLabel={`${salon.rating} stars from ${salon.ratingCount}`} accessible style={styles.rating}>
      <Icon size={13} source={icons.star} tint={color.white} />
      <Words style={styles.stars}>{salon.rating.toFixed(1)}</Words>
    </View>
  )
}

export function Heart({ salon }: { salon: Pick<SalonDto, 'id' | 'name'> }) {
  const { saved, toggleSaved } = useBeauty()
  const on = saved.has(salon.id)
  return (
    <IconButton
      icon={on ? icons.heartFull : icons.heart}
      label={on ? `Remove ${salon.name} from saved` : `Save ${salon.name}`}
      onPress={() => void toggleSaved(salon.id)}
      tint={on ? color.red : color.navy}
    />
  )
}

export function SalonCard({ salon }: { salon: SalonDto }) {
  const { open } = useBeauty()
  return (
    <View style={[box.card, !salon.isAcceptingBookings && styles.closed]}>
      <Press onPress={() => open({ id: salon.id, name: 'salon' })} style={styles.whole}>
        <Photo icon={icons.store} style={styles.photo} uri={salon.photos[0] ?? ''} />
        <View style={styles.words}>
          <View style={styles.nameRow}>
            <Words style={[text.strong, box.fill]}>{salon.name}</Words>
            <Rating salon={salon} />
          </View>
          <Words style={text.small}>
            {[salon.area || salon.city, salon.distanceKm !== null && `${salon.distanceKm} km`, servesNames[salon.serves]].filter(Boolean).join(' · ')}
          </Words>
          {!salon.isAcceptingBookings ? (
            <Words style={text.small}>Not taking bookings right now</Words>
          ) : salon.fromPaise !== null ? (
            <Words style={text.strong}>From {rupees(salon.fromPaise)}</Words>
          ) : null}
        </View>
      </Press>
      <View style={styles.heart}><Heart salon={salon} /></View>
    </View>
  )
}

const styles = themed(() => ({
  whole: { gap: 10 },
  words: { gap: 3 },
  nameRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 10 },
  heart: { position: 'absolute', right: 22, top: 22 },
  photo: { alignItems: 'center', aspectRatio: 2.2, backgroundColor: color.field, borderRadius: 14, justifyContent: 'center', width: '100%' },
  closed: { opacity: 0.6 },
  rating: { alignItems: 'center', backgroundColor: color.success, borderRadius: 9, flexDirection: 'row', gap: 3, paddingHorizontal: 7, paddingVertical: 3 },
  stars: { color: color.white, fontSize: 12.5, fontWeight: '700' },
}))
