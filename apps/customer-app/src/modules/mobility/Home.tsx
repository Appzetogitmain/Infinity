import { useEffect, useRef, useState } from 'react'
import { Image, Pressable, ScrollView, View } from 'react-native'
import type { ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { TaxiBanner } from '@shared/contracts/mobility'
import { photoUrl } from '../../api'
import { Icon, Label, color, themed, tone } from '../../ui'
import { addressAt } from './Places'
import { Picture } from './Vehicles'
import { useCurrent } from './booking'
import { locate } from './location'
import { describe } from './model'
import { IconButton, Row, TextLink, Words, box, icons, text } from './parts'
import { serviceArt, useServices } from './shortcuts'
import { useTaxi } from './store'
import type { Route } from './store'

const links: { title: string; body: string; icon: number; page: Route }[] = [
  { body: 'Rides, parcels and rentals', icon: icons.history, page: { name: 'trips' }, title: 'My trips' },
  { body: 'Add money and see refunds', icon: icons.wallet, page: { name: 'wallet' }, title: 'My wallet' },
  { body: 'People we call in an emergency', icon: icons.sos, page: { name: 'safety' }, title: 'Safety' },
  { body: 'Both of you get a reward', icon: icons.gift, page: { name: 'invite' }, title: 'Invite a friend' },
  { body: 'Write to our team', icon: icons.help, page: { name: 'help' }, title: 'Rides & rental help' },
]

/** The first page: where to, the services and what is new. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { onClose, open } = useTaxi()
  const { top, bottom } = useSafeAreaInsets()
  const { shown, isOn, openService } = useServices()
  const pickup = useAddress()
  const popular = ([
    { key: 'bike', text: 'Quick & affordable rides', title: 'Bike Taxi' },
    { key: 'parcel', text: 'Send your parcel anywhere', title: 'Parcel' },
  ] as const).filter(({ key }) => isOn(key))
  return (
    <View style={box.fill}>
      <View style={[styles.top, { paddingTop: top + 8 }]}>
        <IconButton icon={icons.chevron} label="Back" onPress={onClose} style={styles.back} />
        <Pressable accessibilityRole="search" onPress={() => open({ name: 'book' })} style={({ pressed }) => [styles.where, pressed && styles.pressed]}>
          <Icon size={20} source={icons.search} tint={color.brand} />
          <Label style={styles.whereText}>Where to?</Label>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" onPress={() => open({ name: 'book' })} style={styles.pickup}>
          <View style={styles.dot} />
          <Label adjustsFontSizeToFit={false} style={styles.pickupText}>Pickup: {pickup}</Label>
          <View style={styles.right}>
            <Icon size={15} source={icons.chevron} tint={color.textMuted} />
          </View>
        </Pressable>

        {isInFront && <Current />}

        {shown.length > 0 && (
          <View style={styles.tiles}>
            {shown.map(({ key, tile }) => (
              <Pressable accessibilityRole="button" key={key} onPress={() => openService(key)} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
                <Image resizeMode="contain" source={serviceArt[key].small} style={styles.tileArt} />
                <Label style={styles.tileText}>{tile}</Label>
              </Pressable>
            ))}
          </View>
        )}

        <Banners isInFront={isInFront} />

        {popular.length > 0 && (
          <View style={box.gap}>
            <View style={box.between}>
              <Label style={styles.heading}>Popular services</Label>
              <TextLink label="View all" onPress={() => open({ name: 'services' })} />
            </View>
            <View style={styles.popular}>
              {popular.map((one) => (
                <Pressable accessibilityRole="button" key={one.key} onPress={() => openService(one.key)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
                  <View style={styles.cardArt}>
                    <View style={styles.disc} />
                    <Image resizeMode="contain" source={serviceArt[one.key].big} style={styles.cardPicture} />
                  </View>
                  <View style={styles.cardBody}>
                    <Label style={styles.cardTitle}>{one.title}</Label>
                    <Words style={styles.cardText}>{one.text}</Words>
                    <View style={styles.outline}>
                      <Label style={styles.outlineText}>Book now</Label>
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <Label style={styles.heading}>More</Label>
        {links.map(({ page, ...link }) => (
          <Row key={link.title} onPress={() => open(page)} {...link} />
        ))}
      </ScrollView>
    </View>
  )
}

/** Where the customer is, in words. */
function useAddress() {
  const [address, setAddress] = useState('Current location')
  useEffect(() => {
    let isOpen = true
    void locate()
      .then(addressAt)
      .then((found) => isOpen && found && setAddress(found))
      .catch(() => isOpen && setAddress('Choose the pickup'))
    return () => {
      isOpen = false
    }
  }, [])
  return address
}

/** The ride that is going on, or the one that is still to be paid. */
function Current() {
  const { open } = useTaxi()
  const { data: ride } = useCurrent(15_000)
  if (!ride) return null
  const { title, body } = describe(ride)
  return (
    <Pressable accessibilityRole="button" onPress={() => open({ id: ride.id, name: 'ride' })} style={({ pressed }) => [styles.current, box.row, pressed && styles.pressed]}>
      <Picture height={38} imageUrl={ride.vehicleImageUrl} kind={ride.vehicleKind} width={58} />
      <View style={box.fill}>
        <Label style={text.strong}>{title}</Label>
        <Label style={text.small}>{body}</Label>
      </View>
      <View style={styles.right}>
        <Icon size={17} source={icons.chevron} tint={color.brand} />
      </View>
    </Pressable>
  )
}

type Slide = TaxiBanner & { button: string }
/** Shown until an admin adds slides. */
const ownSlides: Slide[] = [
  { button: 'Explore services', highlight: 'Travel more!', imageUrl: '', opens: 'ride', text: 'From city rides to long trips, we have got you covered.', title: 'Ride smart' },
  { button: 'Send now', highlight: 'Across the city', imageUrl: '', opens: 'parcel', text: 'Pick-up and drop at your door, tracked live.', title: 'Send a parcel' },
  { button: 'Book now', highlight: 'Beat the traffic', imageUrl: '', opens: 'bike', text: 'Quick and affordable rides, a tap away.', title: 'Bike Taxi' },
]
const SLIDE_MS = 4_500

/** Slides that move on by themselves, until a finger holds them. */
function Banners({ isInFront }: { isInFront: boolean }) {
  const { config, open } = useTaxi()
  const { isOn, openService } = useServices()
  const [width, setWidth] = useState(0)
  const [at, setAt] = useState(0)
  const [isHeld, setIsHeld] = useState(false)
  const list = useRef<ScrollViewInstance>(null)
  const isOwn = !config?.banners.length
  const slides = (isOwn ? ownSlides : config.banners.map((banner) => ({ ...banner, button: 'Book now' }))).filter(({ opens }) => isOn(opens))
  const count = slides.length

  useEffect(() => {
    if (!width || count < 2 || isHeld || !isInFront) return
    const timer = setTimeout(() => {
      const next = (at + 1) % count
      list.current?.scrollTo({ animated: true, x: next * width })
      setAt(next)
    }, SLIDE_MS)
    return () => clearTimeout(timer)
  }, [at, count, isHeld, isInFront, width])

  if (count === 0) return null
  return (
    <View onLayout={({ nativeEvent: { layout } }) => setWidth(Math.round(layout.width))}>
      <ScrollView
        horizontal
        onMomentumScrollEnd={({ nativeEvent: { contentOffset } }) => {
          setIsHeld(false)
          if (width) setAt(Math.round(contentOffset.x / width))
        }}
        onScrollBeginDrag={() => setIsHeld(true)}
        pagingEnabled
        ref={list}
        showsHorizontalScrollIndicator={false}
        style={styles.slides}
      >
        {width > 0 &&
          slides.map((slide, i) => (
            <Pressable
              accessibilityLabel={`${slide.title}. ${slide.highlight}. ${slide.button}`}
              accessibilityRole="button"
              key={i}
              onPress={() => (isOwn && slide.opens === 'ride' ? open({ name: 'services' }) : openService(slide.opens))}
              style={{ width }}
            >
              {slide.imageUrl ? (
                <Image resizeMode="cover" source={{ uri: photoUrl(slide.imageUrl) }} style={styles.slide} />
              ) : (
                <View style={styles.slide}>
                  <Image resizeMode="contain" source={serviceArt[slide.opens].big} style={styles.slideArt} />
                  <View style={styles.slideText}>
                    <Label style={styles.slideTitle}>{slide.title}</Label>
                    <Label style={[styles.slideTitle, styles.slideHot]}>{slide.highlight}</Label>
                    <Words style={styles.slideBody}>{slide.text}</Words>
                    <View style={styles.slideButton}>
                      <Label style={styles.slideButtonText}>{slide.button}</Label>
                      <Icon size={13} source={icons.arrow} tint={color.white} />
                    </View>
                  </View>
                </View>
              )}
            </Pressable>
          ))}
      </ScrollView>
      {count > 1 && (
        <View aria-hidden style={styles.dots}>
          {slides.map((_, i) => (
            <View key={i} style={[styles.slideDot, i === at && styles.slideDotOn]} />
          ))}
        </View>
      )}
    </View>
  )
}

const styles = themed(() => {
  const wash = `linear-gradient(135deg, ${tone('#EFFAF6')} 0%, ${tone('#CDEBE1')} 100%)`
  const lift = '0px 2px 6px #14213D14'
  return {
    pressed: { opacity: 0.75 },
    top: { alignItems: 'center', backgroundColor: color.white, flexDirection: 'row', gap: 10, paddingBottom: 10, paddingHorizontal: 16 },
    back: { transform: [{ rotate: '90deg' }] },
    where: { alignItems: 'center', backgroundColor: color.field, borderRadius: 26, flex: 1, flexDirection: 'row', gap: 12, minHeight: 50, paddingHorizontal: 18 },
    whereText: { color: color.text, fontSize: 17, fontWeight: '700' },
    content: { gap: 14, paddingHorizontal: 16, paddingTop: 8 },
    pickup: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 34, paddingHorizontal: 4 },
    dot: { backgroundColor: color.success, borderRadius: 5, height: 10, width: 10 },
    pickupText: { color: color.textMuted, flex: 1, fontSize: 13, fontWeight: '500' },
    right: { transform: [{ rotate: '-90deg' }] },
    current: { backgroundColor: color.white, borderColor: color.brand, borderRadius: 18, borderWidth: 1.5, padding: 12 },
    tiles: { flexDirection: 'row', gap: 10 },
    tile: {
      alignItems: 'center',
      borderColor: color.line,
      borderRadius: 22,
      borderWidth: 1,
      boxShadow: lift,
      experimental_backgroundImage: wash,
      flex: 1,
      gap: 4,
      height: 84,
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    tileArt: { height: 46, width: '100%' },
    tileText: { color: color.text, fontSize: 12.5, fontWeight: '700' },
    slides: { borderRadius: 22 },
    slide: { borderColor: color.line, borderRadius: 22, borderWidth: 1, experimental_backgroundImage: wash, height: 140, overflow: 'hidden' },
    slideArt: { bottom: 8, height: 84, position: 'absolute', right: 4, width: '46%' },
    slideText: { flex: 1, justifyContent: 'center', paddingLeft: 16, width: '62%' },
    slideTitle: { color: color.text, fontSize: 19, fontWeight: '800', lineHeight: 24 },
    slideHot: { color: color.brand },
    slideBody: { fontSize: 11.5, lineHeight: 15, marginTop: 3 },
    slideButton: {
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: color.navy,
      borderRadius: 15,
      flexDirection: 'row',
      gap: 6,
      height: 30,
      marginTop: 8,
      paddingHorizontal: 13,
    },
    slideButtonText: { color: color.white, fontSize: 12, fontWeight: '700' },
    dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 8 },
    slideDot: { backgroundColor: color.line, borderRadius: 3, height: 6, width: 6 },
    slideDotOn: { backgroundColor: color.brand, width: 18 },
    heading: { color: color.text, fontSize: 16.5, fontWeight: '700' },
    popular: { flexDirection: 'row', gap: 12 },
    card: {
      alignItems: 'center',
      borderRadius: 22,
      boxShadow: lift,
      experimental_backgroundImage: wash,
      flex: 1,
      flexDirection: 'row',
      gap: 6,
      minHeight: 108,
      padding: 9,
    },
    cardArt: { alignItems: 'center', height: 76, justifyContent: 'center', width: 58 },
    disc: { backgroundColor: '#FFFFFF8C', borderRadius: 28, height: 56, position: 'absolute', width: 56 },
    cardPicture: { height: 64, width: 60 },
    cardBody: { flex: 1, gap: 3 },
    cardTitle: { color: color.text, fontSize: 14.5, fontWeight: '800' },
    cardText: { fontSize: 11, lineHeight: 14 },
    outline: {
      alignSelf: 'flex-start',
      backgroundColor: '#FFFFFFB3',
      borderColor: color.brand,
      borderRadius: 13,
      borderWidth: 1.2,
      height: 26,
      justifyContent: 'center',
      marginTop: 4,
      paddingHorizontal: 11,
    },
    outlineText: { color: color.brand, fontSize: 11, fontWeight: '700' },
  }
})
