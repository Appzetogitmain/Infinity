import { Image, StyleSheet, View, useWindowDimensions } from 'react-native'
import { rupees } from '../../kit/format'
import { Skeleton } from '../../kit/parts'
import { Label } from '../../ui'
import { dealOf } from './model'
import type { mainAisles } from './model'
import { HangingTag, Photo, Press, wash } from './parts'
import { SIDE } from './Sections'
import { useShop } from './shop'
import { useActions } from './store'
import { artOf, mint } from './tabs'

const GAP = 12

/** Categories with what is off there, three in a row. */
export function Deals({ mains }: { mains: ReturnType<typeof mainAisles> }) {
  const { isLoading } = useShop()
  const { open } = useActions()
  const { width } = useWindowDimensions()
  const wide = Math.floor((width - 2 * SIDE - 2 * GAP) / 3)
  const filled = mains.filter((aisle) => aisle.items.length > 0)
  // One or two full rows.
  const cards = filled.slice(0, filled.length >= 6 ? 6 : 3)

  if (isLoading)
    return (
      <View accessibilityLabel="Loading" accessible style={styles.cards}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton height={120} key={i} radius={14.5} shade="#BDEBDD" width={wide} />
        ))}
      </View>
    )
  if (cards.length < 3) return null
  return (
    <View style={styles.cards}>
      {cards.map((aisle) => (
        <SmallCard aisle={aisle} key={aisle.id} onPress={() => open({ id: aisle.id, name: 'aisle' })} wide={wide} />
      ))}
    </View>
  )
}

/** A category with what is off there, and photos of its products like cards in a hand. */
function SmallCard({ aisle: { name, items }, wide, onPress }: { aisle: ReturnType<typeof mainAisles>[number]; wide: number; onPress: () => void }) {
  const deal = dealOf(items.map(({ product }) => product))
  const photos = [...new Set(items.map(({ product }) => product.image).filter(Boolean))].slice(0, 3)
  return (
    <Press accessibilityLabel={name} onPress={onPress} style={[styles.small, wash('linear-gradient(180deg, #B4F0E0 0%, #7FDEC8 100%)'), { width: wide }]}>
      {deal && (deal.off ? <HangingTag deal={`${deal.off}% OFF`} lead="Up to" /> : <HangingTag deal={rupees(deal.fromPaise ?? 0)} lead="From" />)}
      <View style={styles.smallHead}>
        <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.smallName}>
          {name}
        </Label>
      </View>
      {photos.length > 0 ? (
        <View style={styles.hand}>
          {photos[1] && <Photo style={[styles.leaf, styles.leafLeft]} uri={photos[1]} />}
          {photos[2] && <Photo style={[styles.leaf, styles.leafRight]} uri={photos[2]} />}
          <Photo style={[styles.leaf, styles.leafFirst]} uri={photos[0]!} />
        </View>
      ) : (
        <Image resizeMode="contain" source={artOf(name)} style={styles.drawing} />
      )}
    </Press>
  )
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: SIDE, paddingTop: 12 },
  small: { alignItems: 'center', borderRadius: 14.5, height: 120, overflow: 'hidden' },
  smallHead: { height: 36, justifyContent: 'center', paddingHorizontal: 7 },
  smallName: { color: mint.ink, fontSize: 12.5, fontWeight: '600', letterSpacing: 0.1, lineHeight: 14, textAlign: 'center' },
  hand: { bottom: 0, height: 62, position: 'absolute', width: 106 },
  leaf: { backgroundColor: '#FFFFFF', borderColor: mint.soft, borderRadius: 8, borderWidth: 1.5, height: 54, position: 'absolute', width: 46 },
  leafFirst: { bottom: -4, height: 62, left: 28, width: 50 },
  leafLeft: { bottom: -7, left: 4, transform: [{ rotate: '-9deg' }] },
  leafRight: { bottom: -7, right: 4, transform: [{ rotate: '9deg' }] },
  drawing: { bottom: -7, height: 80, position: 'absolute', width: 106 },
})
