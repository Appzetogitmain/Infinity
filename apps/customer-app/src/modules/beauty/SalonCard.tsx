import { View } from 'react-native'
import type { SalonDto } from '@shared/contracts/beauty'
import { rupees } from '../../kit/format'
import { IconButton, Photo, Press, Words, box, icons, text } from '../../kit/parts'
import { Icon, color, themed } from '../../ui'
import { servesNames } from './model'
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
    <Press onPress={() => open({ id: salon.id, name: 'salon' })} style={[box.card, !salon.isAcceptingBookings && styles.closed]}>
      <Photo icon={icons.store} style={styles.photo} uri={salon.photos[0] ?? ''} />
      <View style={box.row}>
        <View style={box.fill}>
          <Words style={text.strong}>{salon.name}</Words>
          <Words style={text.small}>
            {[salon.area || salon.city, salon.distanceKm !== null && `${salon.distanceKm} km`, servesNames[salon.serves]].filter(Boolean).join(' · ')}
          </Words>
          <Words style={text.small}>
            {salon.isAcceptingBookings ? (salon.fromPaise === null ? '' : `From ${rupees(salon.fromPaise)}`) : 'Not taking bookings right now'}
          </Words>
        </View>
        <Rating salon={salon} />
        <Heart salon={salon} />
      </View>
    </Press>
  )
}

const styles = themed(() => ({
  photo: { alignItems: 'center', aspectRatio: 2.2, backgroundColor: color.field, borderRadius: 14, justifyContent: 'center', width: '100%' },
  closed: { opacity: 0.6 },
  rating: { alignItems: 'center', backgroundColor: color.success, borderRadius: 9, flexDirection: 'row', gap: 3, paddingHorizontal: 7, paddingVertical: 3 },
  stars: { color: color.white, fontSize: 12.5, fontWeight: '700' },
}))
