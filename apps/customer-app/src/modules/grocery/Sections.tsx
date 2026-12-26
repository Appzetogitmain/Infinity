import { StyleSheet, View, useWindowDimensions } from 'react-native'
import type { StyleProp, ViewStyle } from 'react-native'
import { Icon, Label } from '../../ui'
import { ProductGrid, ProductRow } from './Cards'
import type { Aisle, Item } from './model'
import { AislePicture, Photo, Press, g, icons } from './parts'
import { useActions } from './store'

/** The space at both sides of a page. */
export const SIDE = 12

export const Title = ({ title, about }: { title: string; about?: string }) => (
  <View style={styles.title}>
    <Label accessibilityRole="header" style={styles.titleText}>
      {title}
    </Label>
    {about ? <Label style={styles.about}>{about}</Label> : null}
  </View>
)

/** The wide button under some products that opens all of them. */
export function SeeAll({ items, onPress, style }: { items: Item[]; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const photos = [...new Set(items.map(({ product }) => product.image).filter(Boolean))].slice(-3)
  return (
    <Press accessibilityLabel="See all products" onPress={onPress} style={[styles.all, style]}>
      <View style={styles.allPhotos}>
        {photos.map((uri, i) => (
          <Photo key={uri} style={[styles.allPhoto, i > 0 && styles.allNext]} uri={uri} />
        ))}
      </View>
      <Label style={styles.allText}>See all products</Label>
      <View style={styles.caret}>
        <Icon size={11} source={icons.caret} tint={g.navy} />
      </View>
    </Press>
  )
}

/** Products under a title, in rows of three or in one row that scrolls sideways. */
export function Products({
  title,
  about,
  items,
  isRow = false,
  max = 6,
  onAll,
}: {
  title: string
  about?: string
  items: Item[]
  isRow?: boolean
  max?: number
  /** Opens all of them. */
  onAll?: () => void
}) {
  const { width } = useWindowDimensions()
  if (!items.length) return null
  // Only full rows. What is left over is behind "See all products".
  const shown = Math.min(max, items.length - (items.length > 3 ? items.length % 3 : 0))
  return (
    <View>
      <Title about={about} title={title} />
      {isRow ? (
        <ProductRow items={items} />
      ) : (
        <View style={styles.side}>
          <ProductGrid items={items.slice(0, shown)} wide={width - 2 * SIDE} />
        </View>
      )}
      {onAll && <SeeAll items={items} onPress={onAll} />}
    </View>
  )
}

/** Categories, four in a row, each a picture with its name below. */
export function Tiles({ title, aisles }: { title?: string; aisles: Aisle[] }) {
  const { open } = useActions()
  const { width } = useWindowDimensions()
  const wide = (width - 2 * SIDE - 3 * 8) / 4
  if (!aisles.length) return null
  return (
    <View>
      {title && <Title title={title} />}
      <View style={styles.tiles}>
        {aisles.map((aisle) => (
          <Press accessibilityLabel={aisle.name} key={aisle.id} onPress={() => open({ id: aisle.id, name: 'aisle' })} style={{ width: wide }}>
            <View style={styles.tile}>
              <AislePicture aisle={aisle} fit={styles.tileArt} style={styles.whole} />
            </View>
            <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.tileName}>
              {aisle.name}
            </Label>
          </Press>
        ))}
      </View>
    </View>
  )
}

/** Large cards, three in a row: the name above, the picture standing on the lower edge. */
export function Cards({ title, aisles }: { title?: string; aisles: Aisle[] }) {
  const { open } = useActions()
  const { width } = useWindowDimensions()
  const wide = Math.floor((width - 2 * SIDE - 2 * 12.5) / 3)
  return (
    <View>
      {title && <Title title={title} />}
      <View style={styles.cards}>
        {aisles.map((aisle) => (
          <Press accessibilityLabel={aisle.name} key={aisle.id} onPress={() => open({ id: aisle.id, name: 'aisle' })} style={[styles.card, { width: wide }]}>
            <View style={styles.cardName}>
              <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.cardText}>
                {aisle.name}
              </Label>
            </View>
            <AislePicture aisle={aisle} fit={styles.standing} style={styles.cardPicture} />
          </Press>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  whole: { height: '100%', width: '100%' },
  side: { paddingHorizontal: SIDE },
  gap: { height: 14 },

  title: { gap: 2, marginBottom: 13, marginTop: 24, paddingHorizontal: SIDE },
  titleText: { color: g.text, fontSize: 17.5, fontWeight: '800', letterSpacing: 0.1, lineHeight: 23 },
  about: { color: g.text, fontSize: 13, letterSpacing: 0.2, lineHeight: 18 },

  all: {
    alignItems: 'center',
    backgroundColor: '#F6F8FE',
    borderColor: '#E8EAF0',
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    height: 44,
    justifyContent: 'center',
    marginHorizontal: SIDE,
    marginTop: 20,
  },
  allPhotos: { flexDirection: 'row', marginRight: 9 },
  allPhoto: { backgroundColor: g.white, borderColor: g.white, borderRadius: 14, borderWidth: 1.5, height: 28, width: 28 },
  allNext: { marginLeft: -10 },
  allText: { color: g.navy, fontSize: 14, fontWeight: '600' },
  caret: { marginLeft: 3, transform: [{ rotate: '-90deg' }] },

  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: SIDE, rowGap: 9 },
  tile: { backgroundColor: g.tile, borderRadius: 12, height: 90, overflow: 'hidden' },
  tileArt: { bottom: -3, height: '104%', left: '-2%', position: 'absolute', width: '104%' },
  tileName: { color: g.text, fontSize: 12.5, fontWeight: '600', letterSpacing: 0, lineHeight: 16, marginTop: 5, textAlign: 'center' },

  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 12.5, paddingBottom: 14, paddingHorizontal: SIDE },
  card: { backgroundColor: g.tile, borderRadius: 13, height: 112, overflow: 'hidden' },
  cardName: { alignItems: 'center', height: 44, justifyContent: 'center', marginTop: 3, paddingHorizontal: 6 },
  cardText: { color: '#1C1C1C', fontSize: 12.5, fontWeight: '600', letterSpacing: 0.1, lineHeight: 15.5, textAlign: 'center' },
  cardPicture: { height: 65, width: '100%' },
  // Its objects stand a little above the lower edge of the drawing.
  standing: { bottom: -12, height: 88, position: 'absolute' },
})
