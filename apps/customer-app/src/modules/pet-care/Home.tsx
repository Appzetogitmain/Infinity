import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { providerSchema, speciesNames } from '@shared/contracts/pet-care'
import type { BookingDto, PetDto, WalkDto } from '@shared/contracts/pet-care'
import type { FeatureId, Going as Other } from '@shared/contracts/pet-care/features'
import type { StayDto } from '@shared/contracts/pet-care/stays'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import type { Point } from '../../places'
import { Icon } from '../../ui'
import { bookingWords, isCurrent, showKm, showTime, walkWords } from './model'
import { StayRow } from './Stay'
import type { Service, ServiceId } from './Services'
import { Arrow, Body, Failed, Header, Loading, Notice, Photo, Press, SectionHead, StatusPill, Words, box, icons, k, text } from './parts'
import { design } from './pictures'

export type Going = { bookings: BookingDto[]; walks: WalkDto[]; stays: StayDto[]; others: Other[] }
type One = BookingDto | WalkDto | StayDto | Other
type Openers = { onBooking: (id: string) => void; onOpenWalk: (id: string) => void; onStay: (id: string) => void; onFeature: (id: FeatureId, startId?: string) => void }
const everything = (going: Going | undefined): One[] => [...(going?.bookings ?? []), ...(going?.walks ?? []), ...(going?.stays ?? []), ...(going?.others ?? [])]
const dayOf = (one: One) => ('feature' in one ? one.at : 'nights' in one ? one.firstDay : one.startsAt)
const isNow = (one: One) => ('feature' in one ? one.isCurrent : isCurrent(one))
const asks = (one: One) => ('feature' in one ? one.ask !== '' : one.duePaise > 0)
/** A pack or a training plan runs for weeks. It must not hide the walk of today. */
const isLong = (one: One) => 'feature' in one && ['packs', 'training'].includes(one.feature)
/** First what waits for the owner, then by day, with what runs for weeks at the end. */
const currentOf = (all: One[]) => all.filter(isNow).sort((a, b) => Number(asks(b)) - Number(asks(a)) || Number(isLong(a)) - Number(isLong(b)) || dayOf(a).localeCompare(dayOf(b)))
/** More of them would push away what can be booked. The others are under Bookings. */
const SHOWN = 2
const OneRow = ({ one, onBooking, onOpenWalk, onStay, onFeature }: Openers & { one: One }) =>
  'feature' in one ? <OtherRow one={one} onPress={() => onFeature(one.feature, one.id)} />
  : 'nights' in one ? <StayRow onPress={() => onStay(one.id)} stay={one} />
  : 'pets' in one ? <WalkRow onPress={() => onOpenWalk(one.id)} walk={one} />
  : <BookingRow booking={one} onPress={() => onBooking(one.id)} />
type Loaded<T> = { data: T | undefined; error: string | undefined; reload: () => Promise<void> }

/** The first page of the module, for everybody. A pet is asked for only when something is booked. */
export function Home({ name, pets, going, place, near, services, onServices, onSearch, onFind, onClose, onPlace, onAdd, onPet, onEmergency, onProvider, onHistory, ...open }: Openers & {
  /** The first name of the customer. */
  name: string
  pets: Loaded<PetDto[]>
  going: Loaded<Going>
  /** The address that searches start from, in a few words. */
  place: string
  near: Point | undefined
  services: Service[]
  onServices: () => void
  /** Opens the services with the keyboard up. */
  onSearch: () => void
  onFind: () => void
  onClose: () => void
  onPlace: () => void
  onAdd: () => void
  onPet: (id: string) => void
  onEmergency: () => void
  onProvider: (id: string) => void
  onHistory: () => void
}) {
  const { width } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const list = pets.data ?? []
  const now = currentOf(everything(going.data))
  const [busy, setBusy] = useState(false)
  const refresh = async () => {
    setBusy(true)
    await Promise.all([pets.reload(), going.reload()])
    setBusy(false)
  }
  const goTo = (id: ServiceId) => services.find((one) => one.id === id)?.onPress()
  /** The picture is as wide as the phone, and the search box covers the one that is drawn in it. */
  const high = width * HERO
  const tile = Math.floor((width - SIDE * 2 - TILE_GAP * 3) / 4)
  /** The page moved under the clock of the phone, which then needs something behind it. */
  const [isUnder, setUnder] = useState(false)
  return (
    <View style={styles.whole}>
      <ScrollView
        contentContainerStyle={styles.page}
        onScroll={({ nativeEvent }) => setUnder(nativeEvent.contentOffset.y > high * 0.2)}
        refreshControl={<RefreshControl colors={[k.accent]} onRefresh={() => void refresh()} progressViewOffset={top} refreshing={busy} tintColor={k.accent} />}
        scrollEventThrottle={32}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ height: high }}>
          <Image accessible={false} source={design.hero} style={styles.cover} />
          <View style={[styles.topRow, { top: Math.max(top + 4, high * 0.2) }]}>
            <Press accessibilityLabel="Back to all of Infinity" hitSlop={10} onPress={onClose}><Arrow size={20} tint={k.text} to="left" /></Press>
            <Press accessibilityLabel={`Near ${place || 'no address yet'}. Change`} hitSlop={8} onPress={onPlace} style={styles.place}>
              <Icon size={18} source={icons.pin} tint={k.accent} />
              <Text numberOfLines={1} style={styles.placeText}>{place || 'Set address'}</Text>
              <Arrow size={13} tint={k.text} to="down" />
            </Press>
            <Press accessibilityLabel={now.some(asks) ? 'My bookings. One needs your answer' : 'My bookings'} hitSlop={10} onPress={onHistory} style={styles.bell}>
              <Icon size={26} source={icons.bell} tint={k.text} />
              {now.some(asks) && <View style={styles.bellDot} />}
            </Press>
          </View>
          <View style={[styles.hello, { top: high * 0.44 }]}>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.helloName}>{name ? `Hello, ${name}! 👋` : 'Hello! 👋'}</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={styles.helloWords}>Let’s keep your pet happy &amp; healthy</Text>
          </View>
          <Press accessibilityLabel="Search services and products" onPress={onSearch} style={[styles.search, { top: high * 0.757 }]}>
            <Icon size={21} source={icons.search} tint={k.text} />
            <Text numberOfLines={1} style={styles.searchText}>Search services, products...</Text>
          </Press>
        </View>

        <Slides goTo={goTo} wide={width - SIDE * 2} />

        {going.error && !going.data ? <View style={styles.side}><Failed error={going.error} onRetry={() => void going.reload()} /></View> : null}
        {now.length > 0 && (
          <View style={styles.side}>
            <Head onAll={onHistory} title="Going on" />
            <View style={styles.list}>
              {now.slice(0, SHOWN).map((one) => <OneRow key={one.id} one={one} {...open} />)}
            </View>
          </View>
        )}

        <View style={styles.side}>
          <Head onAll={onServices} title="Our Services" />
          <View style={styles.tiles}>
            {tiles.map(({ id, title, picture }) => (
              <Press accessibilityLabel={title.replace('\n', ' ')} key={id} onPress={() => goTo(id)} style={[styles.tile, { height: Math.round((tile * 92) / 113), width: tile }]}>
                <Image accessible={false} source={picture} style={styles.cover} />
                <View style={styles.tileWords}><Text adjustsFontSizeToFit numberOfLines={2} style={styles.tileText}>{title}</Text></View>
              </Press>
            ))}
          </View>
        </View>

        <NearVets near={near} onAll={onFind} onOpen={onProvider} />

        <Press accessibilityLabel="Emergency: clinics to call" onPress={onEmergency} style={[styles.side, styles.sos]}>
          <View style={styles.sosIcon}><Icon size={18} source={icons.phone} tint={k.white} /></View>
          <View style={box.fill}>
            <Words style={styles.sosTitle}>Emergency?</Words>
            <Words>Call a clinic near you now</Words>
          </View>
          <Arrow tint={k.danger} to="right" />
        </Press>

        {list.length > 0 && (
          <View style={styles.side}>
            <Head title="My Pets" />
            <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
              {list.map((pet) => (
                <Press accessibilityLabel={`${pet.name}, ${speciesNames[pet.species]}`} key={pet.id} onPress={() => onPet(pet.id)} style={styles.pet}>
                  <Photo icon={icons.paw} style={styles.petPhoto} uri={pet.photo} />
                  <Text numberOfLines={1} style={styles.petName}>{pet.name}</Text>
                </Press>
              ))}
              <Press accessibilityLabel="Add a pet" onPress={onAdd} style={styles.pet}>
                <View style={[styles.petPhoto, styles.petAdd]}><Icon size={24} source={icons.plus} tint={k.accent} /></View>
                <Words style={styles.petName}>Add</Words>
              </Press>
            </ScrollView>
          </View>
        )}
      </ScrollView>
      {isUnder && <View style={[styles.clock, { height: top }]} />}
    </View>
  )
}

/** The eight on the first page. All of them are under Services. */
const tiles: { id: ServiceId; title: string; picture: number }[] = [
  { id: 'grooming', picture: design.tileGrooming, title: 'Pet Grooming' },
  { id: 'boarding', picture: design.tileBoarding, title: 'Pet Boarding' },
  { id: 'sitting', picture: design.tileSitting, title: 'Pet Sitting' },
  { id: 'walking', picture: design.tileWalking, title: 'Dog Walking' },
  { id: 'food', picture: design.tileFood, title: 'Pet Food\nDelivery' },
  { id: 'adoption', picture: design.tileAdoption, title: 'Pet Adoption' },
  { id: 'vaccination', picture: design.tileVaccination, title: 'Pet Vaccination' },
  { id: 'vet', picture: design.tileVet, title: 'Veterinary\nAppointments' },
]

const slides: { id: ServiceId; title: string; about: string; cta: string; picture: number }[] = [
  { about: 'Because they deserve\nthe best!', cta: 'Book Now', id: 'grooming', picture: design.banner, title: 'Professional\nPet Grooming' },
  { about: 'Follow every step\non the map', cta: 'Book Now', id: 'walking', picture: design.bannerWalking, title: 'Happy Walks,\nEvery Day' },
  { about: 'A photo of your pet\neach day', cta: 'Book Now', id: 'boarding', picture: design.bannerBoarding, title: 'Safe Stays While\nYou Travel' },
  { about: 'From checked\nshelters', cta: 'Meet Them', id: 'adoption', picture: design.bannerAdoption, title: 'Give a Pet\na Home' },
]

/** The strip of offers. It moves on by itself, until somebody moves it. */
function Slides({ wide, goTo }: { wide: number; goTo: (id: ServiceId) => void }) {
  const strip = useRef<ComponentRef<typeof ScrollView>>(null)
  const [at, setAt] = useState(0)
  const [isTouched, setTouched] = useState(false)
  const step = wide + GAP
  const move = (to: number) => {
    const next = (to + slides.length) % slides.length
    strip.current?.scrollTo({ animated: true, x: next * step })
    setAt(next)
  }
  useEffect(() => {
    if (isTouched) return
    const timer = setTimeout(() => {
      const next = (at + 1) % slides.length
      strip.current?.scrollTo({ animated: true, x: next * step })
      setAt(next)
    }, 5000)
    return () => clearTimeout(timer)
  }, [at, isTouched, step])
  const touch = (to: number) => {
    setTouched(true)
    move(to)
  }
  return (
    <View>
      <ScrollView
        contentContainerStyle={styles.slides}
        decelerationRate="fast"
        disableIntervalMomentum
        horizontal
        onMomentumScrollEnd={({ nativeEvent }) => setAt(Math.max(0, Math.min(slides.length - 1, Math.round(nativeEvent.contentOffset.x / step))))}
        onScrollBeginDrag={() => setTouched(true)}
        ref={strip}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
      >
        {slides.map(({ id, title, about, cta, picture }) => (
          <Press accessibilityLabel={`${title} ${about}. ${cta}`.replaceAll('\n', ' ')} key={id} onPress={() => goTo(id)} style={[styles.slide, { width: wide }]}>
            <Image accessible={false} source={picture} style={styles.cover} />
            <View style={styles.slideWords}>
              <Text style={styles.slideTitle}>{title}</Text>
              <Text style={styles.slideText}>{about}</Text>
              <View style={styles.slideButton}><Text style={styles.slideButtonText}>{cta}</Text><Icon size={14} source={icons.arrow} tint={k.text} /></View>
            </View>
          </Press>
        ))}
      </ScrollView>
      <Press accessibilityLabel="Offer before" hitSlop={8} onPress={() => touch(at - 1)} style={[styles.turn, styles.turnLeft]}><Arrow size={15} tint={k.white} to="left" /></Press>
      <Press accessibilityLabel="Next offer" hitSlop={8} onPress={() => touch(at + 1)} style={[styles.turn, styles.turnRight]}><Arrow size={15} tint={k.white} to="right" /></Press>
      <View aria-hidden style={styles.dots}>{slides.map(({ id }, i) => <View key={id} style={[styles.dot, i === at && styles.dotOn]} />)}</View>
    </View>
  )
}

const Head = ({ title, onAll }: { title: string; onAll?: () => void }) => (
  <View style={styles.head}>
    <Text accessibilityRole="header" style={styles.headTitle}>{title}</Text>
    {onAll && <Press accessibilityLabel={`${title}: view all`} hitSlop={10} onPress={onAll} style={styles.headAll}><Text style={styles.headAllText}>View All</Text><Icon size={14} source={icons.arrow} tint={k.dark} /></Press>}
  </View>
)

const vetsSchema = z.array(providerSchema)
/** The nearest vets. */
function NearVets({ near, onOpen, onAll }: { near: Point | undefined; onOpen: (id: string) => void; onAll: () => void }) {
  const where = near ? `&latitude=${near.latitude}&longitude=${near.longitude}` : ''
  const load = useCallback(() => api(`/pet-care/providers?work=veterinary${where}`, vetsSchema), [where])
  const { data } = useLoad(load, 0, `pet-care/near-vets${where}`)
  if (!data) return null
  return (
    <View style={styles.side}>
      <Head onAll={onAll} title={near ? 'Nearby Veterinarians' : 'Veterinarians'} />
      <View style={styles.list}>
        {data.slice(0, 3).map((vet) => {
          const photo = vet.image || vet.photos[0]
          return (
            <Press accessibilityLabel={vet.name} key={vet.id} onPress={() => onOpen(vet.id)} style={styles.vet}>
              {photo ? <Photo icon={icons.paw} style={styles.vetPhoto} uri={photo} /> : <Image accessible={false} source={design.clinic} style={styles.vetPhoto} />}
              <View style={styles.vetWords}>
                <Text numberOfLines={2} style={styles.vetName}>{vet.name}</Text>
                <View style={styles.vetLine}>
                  {vet.ratingCount > 0 && <Icon size={13} source={icons.star} tint={k.star} />}
                  <Text numberOfLines={1} style={styles.vetText}>
                    {vet.ratingCount > 0 ? <><Text style={styles.vetRating}>{vet.rating}</Text> ({vet.ratingCount})</> : 'New here'} • {vet.distanceKm === null ? vet.city : showKm(vet.distanceKm)}
                  </Text>
                </View>
              </View>
              <View style={styles.vetButton}><Text style={styles.vetButtonText}>Book Now</Text></View>
            </Press>
          )
        })}
        {data.length === 0 && (
          <View style={styles.vet}>
            <Image accessible={false} source={design.clinic} style={styles.vetPhoto} />
            <View style={styles.vetWords}>
              <Text style={styles.vetName}>No clinic near you yet</Text>
              <Text style={styles.vetText}>New vets join every week</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  )
}

export function BookingRow({ booking, onPress }: { booking: BookingDto; onPress: () => void }) {
  const { label, tone } = bookingWords[booking.status]
  const asks = booking.lines.some(({ status }) => status === 'proposed') && ['checked_in', 'in_service'].includes(booking.status)
  return (
    <Press accessibilityLabel={`${booking.service.name} for ${booking.pet.name}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{booking.service.name} for {booking.pet.name}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{booking.provider.name} · {showTime(booking.startsAt)}</Words>
      {asks && <Words style={styles.ask}>Your answer is needed about an extra charge</Words>}
      {booking.canPayOnline && booking.status === 'completed' && <Words style={styles.ask}>{rupees(booking.duePaise)} still to pay</Words>}
    </Press>
  )
}

export function WalkRow({ walk, onPress }: { walk: WalkDto; onPress: () => void }) {
  const { label, tone } = walkWords[walk.status]
  return (
    <Press accessibilityLabel={`Walk, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>Walk for {walk.pets.map(({ name }) => name).join(' and ')}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{walk.minutes} minutes · {showTime(walk.startsAt)}</Words>
      {walk.canPayOnline && walk.status === 'returned' && <Words style={styles.ask}>{rupees(walk.duePaise)} still to pay</Words>}
    </Press>
  )
}

function OtherRow({ one: { title, line, label, tone, ask }, onPress }: { one: Other; onPress: () => void }) {
  return (
    <Press accessibilityLabel={`${title}, ${label}`} onPress={onPress} style={box.card}>
      <View style={box.between}>
        <Words style={[text.strong, box.fill]}>{title}</Words>
        <StatusPill label={label} tone={tone} />
      </View>
      <Words>{line}</Words>
      {ask !== '' && <Words style={styles.ask}>{ask}</Words>}
    </Press>
  )
}

/** Everything that was ever booked: what goes on, then the past with the newest first. */
export function History({ going: { data, error, reload }, onBack, onLook, ...open }: { going: Loaded<Going>; onBack: () => void; onLook: () => void } & Openers) {
  const all = everything(data)
  const now = currentOf(all)
  const past = all.filter((one) => !isNow(one)).sort((a, b) => dayOf(b).localeCompare(dayOf(a)))
  return (
    <>
      <Header onBack={onBack} title="My bookings" />
      <Body>
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {data && all.length === 0 && <Notice action={{ label: 'See the services', onPress: onLook }} body="Visits, walks, stays and orders show here." icon={icons.receipt} title="Nothing booked yet" />}
        {now.length > 0 && <SectionHead title="Going on" />}
        {now.map((one) => <OneRow key={one.id} one={one} {...open} />)}
        {past.length > 0 && <SectionHead title="Before" />}
        {past.map((one) => <OneRow key={one.id} one={one} {...open} />)}
      </Body>
    </>
  )
}

/** The space at the sides, between two offers, and the height of the picture at the top for its width. */
const SIDE = 14
const GAP = 12
const TILE_GAP = 8
const HERO = 291 / 500

const styles = StyleSheet.create({
  whole: { backgroundColor: k.page, flex: 1 },
  page: { gap: 16, paddingBottom: 24 },
  side: { marginHorizontal: SIDE },
  cover: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 20 },
  place: { alignItems: 'center', flexDirection: 'row', gap: 5, maxWidth: '40%' },
  placeText: { color: k.text, flexShrink: 1, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  bell: { marginLeft: 'auto' },
  bellDot: { backgroundColor: '#F23B3B', borderRadius: 5, height: 10, position: 'absolute', right: 0, top: 0, width: 10 },
  hello: { left: 16, position: 'absolute', width: '49.5%' },
  helloName: { color: k.text, fontSize: 23, fontWeight: '800', lineHeight: 31 },
  helloWords: { color: k.text, fontSize: 11.5, lineHeight: 17 },
  search: { alignItems: 'center', backgroundColor: k.white, borderRadius: 22, boxShadow: '0px 4px 12px #0B1F3314', flexDirection: 'row', gap: 12, height: 44, left: '2.2%', paddingHorizontal: 17, position: 'absolute', right: '1.6%' },
  searchText: { color: k.sub, flex: 1, fontSize: 14, lineHeight: 20 },
  slides: { gap: GAP, paddingHorizontal: SIDE },
  slide: { aspectRatio: 482 / 192, backgroundColor: k.dark, borderRadius: 24, minHeight: 148, overflow: 'hidden' },
  slideWords: { alignItems: 'flex-start', flex: 1, justifyContent: 'center', paddingLeft: '10.2%' },
  slideTitle: { color: k.white, fontSize: 19.5, fontWeight: '700', lineHeight: 23 },
  slideText: { color: k.white, fontSize: 12.5, lineHeight: 16, marginTop: 4 },
  slideButton: { alignItems: 'center', backgroundColor: k.white, borderRadius: 15, flexDirection: 'row', gap: 6, height: 29, marginTop: 9, paddingHorizontal: 14 },
  slideButtonText: { color: k.text, fontSize: 12.5, fontWeight: '700' },
  turn: { alignItems: 'center', backgroundColor: '#FFFFFF59', borderRadius: 13, bottom: 25, height: 26, justifyContent: 'center', position: 'absolute', width: 26 },
  turnLeft: { left: SIDE + 7 },
  turnRight: { right: SIDE + 7 },
  dots: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 10 },
  dot: { backgroundColor: '#C9CED8', borderRadius: 4, height: 8, width: 8 },
  dotOn: { backgroundColor: k.text },
  head: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  headTitle: { color: k.text, fontSize: 17.5, fontWeight: '800', lineHeight: 23 },
  headAll: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  headAllText: { color: k.dark, fontSize: 13, fontWeight: '600' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: TILE_GAP },
  tile: { backgroundColor: k.tint, borderRadius: 17, overflow: 'hidden' },
  tileWords: { alignItems: 'center', flex: 1, justifyContent: 'center', marginTop: '46%', paddingHorizontal: 3 },
  clock: { backgroundColor: k.white, left: 0, position: 'absolute', right: 0, top: 0 },
  tileText: { color: k.text, fontSize: 10, fontWeight: '600', lineHeight: 12.5, textAlign: 'center' },
  vet: { alignItems: 'center', backgroundColor: '#F6F8FC', borderColor: k.line, borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 10, overflow: 'hidden', paddingRight: 10 },
  vetPhoto: { borderRadius: 15, height: 74, width: 96 },
  vetWords: { flex: 1, gap: 3 },
  vetName: { color: k.text, fontSize: 13, fontWeight: '700', lineHeight: 17 },
  vetLine: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  vetText: { color: k.sub, flexShrink: 1, fontSize: 11.5, lineHeight: 15 },
  vetRating: { color: k.text, fontWeight: '700' },
  vetButton: { backgroundColor: k.dark, borderRadius: 16, height: 32, justifyContent: 'center', paddingHorizontal: 13 },
  vetButtonText: { color: k.white, fontSize: 12, fontWeight: '700' },
  sos: { alignItems: 'center', backgroundColor: k.dangerTint, borderRadius: 16, flexDirection: 'row', gap: 12, padding: 12 },
  sosIcon: { alignItems: 'center', backgroundColor: k.danger, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  sosTitle: { color: k.text, fontSize: 14.5, fontWeight: '800', lineHeight: 19 },
  pet: { alignItems: 'center', gap: 6, width: 80 },
  petPhoto: { borderRadius: 32, height: 64, width: 64 },
  petAdd: { alignItems: 'center', backgroundColor: k.tint, borderColor: k.accent, borderStyle: 'dashed', borderWidth: 1.5, justifyContent: 'center' },
  petName: { color: k.text, fontSize: 13, fontWeight: '600', textAlign: 'center', width: '100%' },
  list: { gap: 10 },
  ask: { color: k.dark, fontWeight: '700' },
})
