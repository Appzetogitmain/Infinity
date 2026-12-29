/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import type { ReactNode } from 'react'
import { Image, Pressable, View } from 'react-native'
import type { GestureResponderEvent, ViewStyle } from 'react-native'
import { t } from './language'
import { Label, color, themed, tone } from './ui'

/** Module id, title, subtitle, badge and badge colour, as in the mockup. */
export const services = [
  ['mobility', 'Mobility', 'Transport', 'Book Ride', '#5421E0'],
  ['food', 'Food', 'Dining', 'Order Food', '#E2336A'],
  ['grocery', 'Grocery', 'Daily Needs', 'Fresh', '#0FC316'],
  ['home-services', 'Home Service & Repairs', 'Help at Home', 'At Home', '#9B26C6'],
  ['repairs', 'Repairs', 'Maintenance', 'Fix It', '#2D46EE'],
  ['healthcare', 'Healthcare', 'Medical', 'Care', '#029481'],
  ['fitness', 'Fitness', 'Sports', 'Stay Fit', '#8839EF'],
  ['pet-care', 'Pet Care', 'Animal Services', 'Pet Care', '#E8476E'],
  ['warehousing', 'Warehousing', 'Fulfillment', 'Warehousing', '#464AF0'],
  ['b2b', 'B2B Procurement', 'Business', 'Shop', '#019D88'],
  ['beauty', 'Beauty', 'Salon & Spa', 'Beauty', '#E13386'],
  ['laundry', 'Laundry', 'Lifestyle', 'Clean', '#6422CE'],
] as const

export type ModuleId = (typeof services)[number][0]

const art = {
  mobility: require('./images/mobility.jpg'),
  food: require('./images/food.jpg'),
  grocery: require('./images/grocery.jpg'),
  'home-services': require('./images/home-services.jpg'),
  repairs: require('./images/repairs.jpg'),
  healthcare: require('./images/healthcare.jpg'),
  fitness: require('./images/fitness.jpg'),
  'pet-care': require('./images/pet-care.jpg'),
  warehousing: require('./images/warehousing.jpg'),
  b2b: require('./images/b2b.jpg'),
  beauty: require('./images/beauty.jpg'),
  laundry: require('./images/laundry.jpg'),
}

/** A card opens nothing until its module is built. `soon` turns one gray under a red slip. */
export function ServiceCard({
  service: [id, title, subtitle, badge, tint],
  soon = false,
  onPress,
  style,
}: {
  service: (typeof services)[number]
  soon?: boolean
  onPress?: () => void
  style: ViewStyle
}) {
  const card = (
    <Card
      art={<Image source={art[id]} style={styles.cover} />}
      badge={badge}
      style={soon || onPress ? styles.fill : style}
      subtitle={subtitle}
      tint={tint}
      title={title}
    />
  )
  if (onPress) {
    return (
      <Pressable
        accessibilityLabel={`${t(title)}, ${t(subtitle)}`}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [style, pressed && styles.pressed]}
      >
        {card}
      </Pressable>
    )
  }
  if (!soon) return card
  return (
    <View style={[style, styles.soon]}>
      <View style={styles.gray}>{card}</View>
      <View style={styles.middle}>
        <View style={styles.slip}>
          <Label style={styles.slipText}>COMING SOON</Label>
        </View>
      </View>
    </View>
  )
}

const moreArt = [
  require('./images/orbit-laundry.png'),
  require('./images/orbit-beauty.png'),
  require('./images/orbit-pet-care.png'),
  require('./images/orbit-fitness.png'),
]

export function MoreCard({
  onPress,
  style,
}: {
  onPress: (event: GestureResponderEvent) => void
  style: ViewStyle
}) {
  return (
    <Pressable
      accessibilityLabel={t('More, all services')}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      <Card
        art={
          <View style={styles.more}>
            <View style={styles.moreIcons}>
              {moreArt.map((source: number) => (
                <Image key={source} source={source} style={styles.moreIcon} />
              ))}
            </View>
          </View>
        }
        badge="View All"
        style={styles.fill}
        subtitle="All Services"
        tint={color.brand}
        title="More"
      />
    </Pressable>
  )
}

function Card({
  art: picture,
  title,
  subtitle,
  badge,
  tint,
  style,
}: {
  art: ReactNode
  title: string
  subtitle: string
  badge: string
  tint: string
  style: ViewStyle
}) {
  return (
    <View style={[styles.card, style, { boxShadow: `0px 4px 8px -2px ${tint}40` }]}>
      {picture}
      <View style={styles.cardEdge} />
      <View style={[styles.badge, { backgroundColor: tint }]}>
        <Label style={styles.badgeText}>{badge}</Label>
      </View>
      <View style={styles.cardText}>
        <Label style={styles.cardTitle}>{title}</Label>
        <Label style={styles.cardSubtitle}>{subtitle}</Label>
      </View>
    </View>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  cover: { height: 'auto', inset: 0, position: 'absolute', width: 'auto' },
  card: {
    borderRadius: 15,
    justifyContent: 'space-between',
    minHeight: 104,
    overflow: 'hidden',
    padding: 7,
  },
  cardEdge: {
    borderColor: '#FFFFFF8C',
    borderRadius: 15,
    borderWidth: 1,
    inset: 0,
    position: 'absolute',
  },
  // On the text itself the border and padding take a pixel from it, which can drop its last word.
  badge: {
    alignSelf: 'flex-start',
    borderColor: '#FFFFFFCC',
    borderRadius: 8,
    borderWidth: 0.5,
    maxWidth: '100%',
    paddingHorizontal: 5,
  },
  badgeText: { color: color.white, fontSize: 7.2, fontWeight: '700', lineHeight: 13.5 },
  cardText: { marginBottom: 1.5, marginHorizontal: 3 },
  cardTitle: { color: color.text, fontSize: 10.5, fontWeight: '700', lineHeight: 14.5 },
  cardSubtitle: { color: '#0F1048', fontSize: 8.4, lineHeight: 12.5 },

  soon: { borderRadius: 15, boxShadow: '0px 4px 8px -2px #00000033', overflow: 'hidden' },
  gray: { filter: [{ grayscale: 1 }], flex: 1 },
  // The slip lies across the picture, above the text. The card cuts off its ends.
  middle: { inset: 0, justifyContent: 'center', paddingBottom: 14, position: 'absolute' },
  slip: {
    alignItems: 'center',
    backgroundColor: color.red,
    borderColor: '#FFFFFF80',
    borderWidth: 0.75,
    height: 19,
    justifyContent: 'center',
    marginHorizontal: -12,
    transform: [{ rotate: '-9deg' }],
  },
  slipText: { color: color.white, fontSize: 9.5, fontWeight: '800', letterSpacing: 1 },

  // Right of the badge and above the text.
  more: {
    alignItems: 'flex-end',
    backgroundColor: tone('#D3F5EA'),
    inset: 0,
    justifyContent: 'center',
    paddingBottom: 14,
    paddingRight: 14,
    position: 'absolute',
  },
  moreIcons: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, width: 54 },
  moreIcon: { height: 25, width: 25 },
}))
