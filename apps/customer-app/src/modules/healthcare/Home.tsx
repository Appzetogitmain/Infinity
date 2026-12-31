/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Image, RefreshControl, ScrollView, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { appointmentSchema } from '@shared/contracts/healthcare'
import type { AppointmentDto, HealthcareBanner, HomeSection, ServiceId, Specialty } from '@shared/contracts/healthcare'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { titleOf } from '../../places'
import { Icon, Label, Text } from '../../ui'
import { doctorList, offerList, placeList } from './Browse'
import { DoctorCard, OfferCard, PlaceCard } from './cards'
import { bannerShape, dateOf, describe, greetingOf, nextOf, searchQuery, showDay, showTime } from './model'
import { Banners, Bone, Emergency, Face, Failed, Notice, Photo, Press, SectionHead, Words, box, color, icons, servicePictures, shade, specialtyIcons, text, useSmall } from './parts'
import { useHealthcare } from './store'

/** How many of a list the first page shows. */
const FEW = 3
/** The services before "View All". */
const FIRST = 4
const ownPicture = require('./images/doctor.webp') as number

const fetchNext = async () => {
  const now = Date.now()
  return { next: nextOf(await api('/healthcare/appointments?limit=50', z.array(appointmentSchema)), now), today: dateOf(now) }
}

/** The first page: an admin writes its words, banners, pictures and order. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { banners, features, home, lists, nameOf, onClose, onLocation, onNotifications, open, reloadHome, user } = useHealthcare()
  const { top } = useSafeAreaInsets()
  const query = searchQuery({ place: user.place, search: '', specialty: undefined })
  const load = useCallback(async () => {
    const [doctors, offers, places] = await Promise.all([
      api(`/healthcare/doctors${query}`, doctorList),
      api(`/healthcare/offers${query ? `${query}&` : '?'}mode=checkup`, offerList),
      api(`/healthcare/places${query}`, placeList),
    ])
    return { doctors: doctors.slice(0, FEW), offers: offers.slice(0, FEW), places: places.slice(0, FEW) }
  }, [query])
  const { data, error, reload } = useLoad(load, 0, `healthcare-first${query}`)

  // Asked again when the customer comes back, for example from booking. Without an answer the card offers to book.
  const { data: booked, reload: reloadNext } = useLoad(fetchNext, isInFront ? 60_000 : 0)
  const [greeting] = useState(() => greetingOf(new Date().getHours()))
  /** A banner that does not load: the page shows the headline with the round picture. */
  const [failedBanner, setFailedBanner] = useState('')

  const go = (id: ServiceId) => open(id === 'ambulances' || id === 'records' ? { name: id } : { list: id, name: 'browse' })
  const opens = ({ linkType, linkValue }: HealthcareBanner) => {
    if (linkType === 'none') return undefined
    if (linkType === 'service') {
      const id = linkValue as ServiceId
      // Nothing opens that this server does not offer.
      if (id === 'records' && !features.records) return undefined
      return () => go(id)
    }
    if (linkType === 'specialty') return () => open({ list: 'doctors', name: 'browse', specialty: linkValue as Specialty })
    return () => open({ id: linkValue, name: linkType })
  }
  const tiles = home.services.filter(({ id, isShown }) => isShown && (id === 'records' ? features.records : id === 'ambulances' || lists.some((one) => one === id)))
  const isSmall = useSmall()
  const [isAll, setAll] = useState(false)
  const specialties = home.specialties.filter(({ isShown }) => isShown)

  const show = (id: HomeSection, title: string) => {
    switch (id) {
      case 'services':
        return tiles.length > 0 && (
          <>
            <SectionHead {...(!isAll && tiles.length > FIRST ? { onAll: () => setAll(true) } : {})} title={title} />
            <View style={styles.grid}>
              {tiles.slice(0, isAll ? tiles.length : FIRST).map((one) => (
                <Press accessibilityLabel={one.note ? `${one.name}. ${one.note}` : one.name} key={one.id} onPress={() => go(one.id)} style={styles.service}>
                  <View style={styles.serviceCard}>
                    {one.image ? <Photo style={styles.serviceIcon} uri={one.image} /> : <View style={[styles.serviceIcon, styles.drawn]}><Image accessible={false} source={servicePictures[one.id]} style={styles.servicePicture} /></View>}
                    <Label style={[styles.serviceName, isSmall && styles.serviceNameSmall]}>{one.name}</Label>
                    {one.note !== '' && <Words style={styles.serviceNote}>{one.note}</Words>}
                  </View>
                </Press>
              ))}
            </View>
          </>
        )
      case 'banners':
        return banners.length > 0 && (
          <Banners
            banners={banners.map((one) => ({ badge: one.badge, cta: one.buttonText, id: one.id, image: one.image, label: [one.badge, one.title, one.subtitle].filter(Boolean).join('. ') || 'Banner', needsShade: one.title !== '', subtitle: one.subtitle, title: one.title, ...withPress(opens(one)) }))}
            ratio={0.46}
          />
        )
      case 'specialties':
        return specialties.length > 0 && (
          <>
            <SectionHead onAll={() => open({ list: 'doctors', name: 'browse' })} title={title} />
            <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>
              {specialties.map((one) => (
                <Press accessibilityLabel={one.name} key={one.id} onPress={() => open({ list: 'doctors', name: 'browse', specialty: one.id })} style={styles.specialty}>
                  {one.image ? <Photo icon={specialtyIcons[one.id]} style={styles.round} uri={one.image} /> : <View style={[styles.round, styles.drawn]}><Icon size={28} source={specialtyIcons[one.id]} tint={color.brand} /></View>}
                  <Words style={styles.tileName}>{nameOf(one.id)}</Words>
                </Press>
              ))}
            </ScrollView>
          </>
        )
      case 'doctors':
        return !!data?.doctors.length && (
          <>
            <SectionHead onAll={() => go('doctors')} title={title} />
            <View style={styles.list}>{data.doctors.map((doctor) => <DoctorCard doctor={doctor} key={doctor.id} />)}</View>
          </>
        )
      case 'checkups':
        return !!data?.offers.length && (
          <>
            <SectionHead onAll={() => go('checkup')} title={title} />
            <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>{data.offers.map((offer) => <OfferCard isTile key={offer.id} offer={offer} />)}</ScrollView>
          </>
        )
      case 'places':
        return !!data?.places.length && (
          <>
            <SectionHead onAll={() => go(data.places[0]!.kind)} title={title} />
            <ScrollView contentContainerStyle={box.rail} horizontal showsHorizontalScrollIndicator={false} style={box.bleed}>{data.places.map((place) => <PlaceCard isTile key={place.id} place={place} />)}</ScrollView>
          </>
        )
      case 'promises':
        return home.promises.length > 0 && (
          <>
            <SectionHead title={title} />
            <View style={[box.card, styles.promises]}>
              {home.promises.map((one, i) => (
                <View key={i} style={box.row}>
                  <View style={[styles.promise, styles.drawn]}><Icon size={20} source={icons.shield} tint={color.brand} /></View>
                  <View style={box.fill}><Words style={text.strong}>{one.title}</Words>{one.text !== '' && <Words style={text.small}>{one.text}</Words>}</View>
                </View>
              ))}
            </View>
          </>
        )
    }
  }
  /** The parts that wait for the lists of doctors, check-ups and clinics. */
  const isListed = home.sections.some(({ id, isShown }) => isShown && (id === 'doctors' || id === 'checkups' || id === 'places'))

  const hello = home.greeting || `${greeting},`
  const headline = home.subtitle || home.title
  const lastWord = headline.trimEnd().lastIndexOf(' ') + 1
  const parts = home.sections.flatMap(({ id, isShown, title }) => {
    const part = isShown && show(id, title)
    return part ? [<View key={id}>{part}</View>] : []
  })

  return (
    <>
      {isInFront && <StatusBar barStyle="dark-content" />}
      <ScrollView
        contentContainerStyle={[styles.page, { paddingTop: top + 20 }]}
        refreshControl={<RefreshControl onRefresh={() => void Promise.all([reload(), reloadHome(), reloadNext()])} progressViewOffset={top} refreshing={false} />}
        showsVerticalScrollIndicator={false}
        style={styles.sky}
      >
        <View style={box.between}>
          <Press accessibilityLabel="Back" hitSlop={6} onPress={onClose} style={styles.plain}><Icon size={24} source={icons.arrow} tint={color.text} /></Press>
          <Press accessibilityLabel="Change the location" onPress={onLocation} style={styles.where}>
            <Icon size={15} source={icons.pin} tint={color.brand} />
            <Label adjustsFontSizeToFit={false} style={styles.whereText}>{user.place ? titleOf(user.place) : (user.city ?? 'Choose your location')}</Label>
            <Icon size={13} source={icons.chevron} tint={color.sub} />
          </Press>
          <Press accessibilityLabel="Notifications" hitSlop={6} onPress={onNotifications} style={[styles.plain, styles.right]}><Icon size={24} source={icons.bell} tint={color.text} /></Press>
        </View>
        {home.banner && failedBanner !== home.banner ? (
          <TopBanner image={home.banner} label={`${hello} ${headline}`} onFail={() => setFailedBanner(home.banner)} onPress={lists.some((id) => id === 'doctors') ? () => go('doctors') : undefined}>
            {home.bannerHasWords && (
              <View style={styles.bannerWords}>
                <Words style={styles.bannerGreeting}>{hello}</Words>
                <Text maxFontSizeMultiplier={1.2} style={styles.bannerHeadline}>{headline}</Text>
              </View>
            )}
          </TopBanner>
        ) : (
          <View style={styles.hero}>
            <View style={styles.heroWords}>
              <Words style={styles.greeting}>{hello}</Words>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} style={styles.headline}>{headline.slice(0, lastWord)}<Text style={styles.blueWord}>{headline.slice(lastWord)}</Text></Text>
            </View>
            <HeroPicture uri={home.picture} />
          </View>
        )}
        <View style={box.row}>
          <Press accessibilityLabel={home.searchHint} onPress={() => go('doctors')} style={styles.search}>
            <Icon size={21} source={icons.search} tint={color.text} />
            <Label style={styles.searchText}>{home.searchHint}</Label>
          </Press>
          <Press accessibilityLabel="Filter by specialty" onPress={() => go('doctors')} style={styles.filter}>
            {[styles.knobRight, styles.knobLeft].map((knob, i) => <View key={i} style={styles.slider}><View style={[styles.knob, knob]} /></View>)}
          </Press>
        </View>
        {lists.some((id) => id === 'doctors') && <BookCard onPress={() => go('doctors')} />}
        {parts.slice(0, 1)}
        {booked?.next && <Next one={booked.next} onPress={(id) => open({ id, name: 'appointment' })} today={booked.today} />}
        <Emergency onAmbulances={() => open({ name: 'ambulances' })} />
        {parts.slice(1)}
        {isListed && !data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <View accessibilityLabel="Loading" accessible style={styles.list}><Bone height={130} radius={22} /><Bone height={130} radius={22} /></View>)}
        {isListed && data && data.doctors.length + data.offers.length + data.places.length === 0 && <Notice action={{ label: 'Change location', onPress: onLocation }} body="Doctors and clinics near your location show here." title="No doctors listed nearby yet" />}
      </ScrollView>
    </>
  )
}

/** The wide picture of an admin in its own shape. A tap opens the doctors. */
function TopBanner({ image, label, onFail, onPress, children }: { image: string; label: string; onFail: () => void; onPress: (() => void) | undefined; children: ReactNode }) {
  const uri = photoUrl(image)
  const [shape, setShape] = useState(2)
  useEffect(() => {
    let isOver = false
    // Without an answer the picture keeps the usual shape.
    Image.getSize(uri, (width, height) => { if (!isOver) setShape(bannerShape(width, height)) }, () => undefined)
    return () => { isOver = true }
  }, [uri])
  const style = [styles.banner, { aspectRatio: shape }]
  const inside = <><Image accessible={false} onError={onFail} resizeMode="cover" source={{ uri }} style={StyleSheet.absoluteFill} />{children}</>
  return onPress ? <Press accessibilityLabel={`${label}. See the doctors`} onPress={onPress} style={style}>{inside}</Press> : <View accessibilityLabel={label} accessible style={style}>{inside}</View>
}

/** The picture of an admin fills the circle, whatever its shape. Ours shows when there is none, or when it does not load. */
function HeroPicture({ uri }: { uri: string }) {
  const [failed, setFailed] = useState('')
  const isSmall = useSmall()
  return <Image accessible={false} onError={() => setFailed(uri)} resizeMode="cover" source={uri && failed !== uri ? { uri: photoUrl(uri) } : ownPicture} style={[styles.picture, isSmall && styles.pictureSmall]} />
}

/** A calendar with a tick, drawn from plain shapes. */
const Calendar = () => (
  <View aria-hidden style={styles.calendar}>
    <View style={styles.calendarTop} />
    <View style={[styles.ring, styles.ringLeft]} />
    <View style={[styles.ring, styles.ringRight]} />
    <View style={styles.days}>{[0, 1, 2, 3, 4, 5].map((day) => <View key={day} style={styles.day} />)}</View>
    <View style={styles.tick}><Icon size={16} source={icons.check} tint={color.white} /></View>
  </View>
)

const BookCard = ({ onPress }: { onPress: () => void }) => (
  <Press accessibilityLabel="Book an appointment" onPress={onPress} style={styles.blue}>
    <View style={styles.blueCircle} />
    <View style={styles.blueWords}>
      <Words style={styles.blueTitle}>Book appointment</Words>
      <Words style={styles.blueText}>Choose a doctor and a time that suits you.</Words>
      <View style={styles.blueButton}><Label style={styles.blueButtonText}>Book now</Label><View style={styles.turned}><Icon size={17} source={icons.arrow} tint={color.brand} /></View></View>
    </View>
    <Calendar />
  </Press>
)

function Next({ one, today, onPress }: { one: AppointmentDto; today: string; onPress: (id: string) => void }) {
  const { nameOf } = useHealthcare()
  const day = showDay(dateOf(one.startAt), today)
  return (
    <View>
      <SectionHead title="Upcoming appointment" />
      <Press accessibilityLabel={`Your next appointment: ${one.title}, ${day}, ${showTime(one.startAt)}`} onPress={() => onPress(one.id)} style={styles.next}>
        <Face photo={one.doctor?.photo ?? ''} size={68} />
        <View style={styles.nextWords}>
          <View style={box.between}>
            <Words style={styles.nextName}>{one.title}</Words>
            <View style={styles.state}><Label style={styles.stateText}>{describe(one.status, one.mode)}</Label></View>
          </View>
          <Words style={text.small}>{one.doctor ? one.doctor.specialties.map(nameOf).join(', ') : one.place.name}</Words>
          <View style={styles.when}>
            <Icon size={15} source={icons.calendar} tint={color.sub} /><Label style={styles.whenText}>{day}</Label>
            <Icon size={15} source={icons.clock} tint={color.sub} /><Label style={styles.whenText}>{showTime(one.startAt)}</Label>
          </View>
        </View>
      </Press>
    </View>
  )
}

const withPress = (onPress: (() => void) | undefined) => (onPress ? { onPress } : {})

const soft = '0px 6px 18px #0B47B814'
const styles = StyleSheet.create({
  sky: { ...shade('linear-gradient(180deg, #E3EEFF 0%, #F5F8FE 420px)'), backgroundColor: '#F5F8FE' },
  page: { gap: 18, paddingBottom: 28, paddingHorizontal: 16 },
  plain: { height: 44, justifyContent: 'center', width: 44 },
  right: { alignItems: 'flex-end' },
  where: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 6, height: 44, paddingHorizontal: 8 },
  whereText: { color: color.text, flexShrink: 1, fontSize: 13.5, fontWeight: '600' },
  hero: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  heroWords: { flex: 1, gap: 4 },
  banner: { backgroundColor: '#CFE2FF', borderRadius: 24, justifyContent: 'flex-end', overflow: 'hidden', width: '100%' },
  bannerWords: { ...shade('linear-gradient(180deg, #0B1F4400 0%, #0B1F44D9 70%)'), gap: 2, padding: 16, paddingTop: 44 },
  bannerGreeting: { color: '#E6EFFF', fontSize: 14, lineHeight: 19 },
  bannerHeadline: { color: color.white, fontSize: 22, fontWeight: '700', lineHeight: 28 },
  greeting: { color: color.sub, fontSize: 17, lineHeight: 23 },
  headline: { color: color.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.5, lineHeight: 37 },
  blueWord: { color: color.brand },
  picture: { backgroundColor: '#CFE2FF', borderColor: color.white, borderRadius: 74, borderWidth: 4, height: 148, width: 148 },
  pictureSmall: { height: 116, width: 116 },
  search: { alignItems: 'center', backgroundColor: color.white, borderRadius: 28, boxShadow: soft, flex: 1, flexDirection: 'row', gap: 12, height: 56, paddingHorizontal: 18 },
  filter: { alignItems: 'center', borderColor: '#6FA5F5', borderRadius: 28, borderWidth: 1, gap: 8, height: 56, justifyContent: 'center', width: 56 },
  slider: { backgroundColor: color.text, borderRadius: 1, height: 2, justifyContent: 'center', width: 22 },
  knob: { backgroundColor: '#EDF4FF', borderColor: color.text, borderRadius: 4, borderWidth: 2, height: 8, position: 'absolute', width: 8 },
  knobLeft: { left: 4 },
  knobRight: { right: 4 },
  searchText: { color: color.sub, flex: 1, fontSize: 14.5, fontWeight: '500' },

  blue: { ...shade('linear-gradient(115deg, #2F86F2 0%, #1660E8 60%, #0F4FCB 100%)'), alignItems: 'center', backgroundColor: color.brand, borderRadius: 24, flexDirection: 'row', gap: 12, overflow: 'hidden', padding: 20 },
  blueCircle: { backgroundColor: '#FFFFFF1F', borderRadius: 100, bottom: -60, height: 200, position: 'absolute', right: -20, width: 200 },
  blueWords: { flex: 1, gap: 5 },
  blueTitle: { color: color.white, fontSize: 18, fontWeight: '700', lineHeight: 23 },
  blueText: { color: '#E6EFFF', fontSize: 13.5, lineHeight: 19 },
  blueButton: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: color.white, borderRadius: 14, flexDirection: 'row', gap: 10, marginTop: 8, paddingHorizontal: 18, paddingVertical: 11 },
  turned: { transform: [{ rotate: '180deg' }] },
  blueButtonText: { color: color.brand, fontSize: 14, fontWeight: '700' },
  next: { alignItems: 'center', backgroundColor: color.white, borderRadius: 22, boxShadow: soft, flexDirection: 'row', gap: 14, padding: 14 },
  nextWords: { flex: 1, gap: 4 },
  nextName: { color: color.text, flex: 1, fontSize: 16, fontWeight: '700' },
  when: { alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 3 },
  whenText: { color: color.sub, fontSize: 13, fontWeight: '500', marginRight: 8 },
  state: { backgroundColor: color.brand, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  stateText: { color: color.white, fontSize: 12, fontWeight: '600' },
  calendar: { backgroundColor: '#F2F7FF', borderRadius: 18, height: 96, marginRight: 8, marginTop: 6, width: 104 },
  calendarTop: { backgroundColor: '#C9DEFF', borderTopLeftRadius: 18, borderTopRightRadius: 18, height: 26 },
  ring: { backgroundColor: color.white, borderRadius: 5, height: 20, position: 'absolute', top: -8, width: 10 },
  ringLeft: { left: 24 },
  ringRight: { right: 24 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingTop: 11 },
  day: { backgroundColor: '#B4D0FB', borderRadius: 5, height: 18, width: 20 },
  tick: { alignItems: 'center', backgroundColor: '#2F86F2', borderColor: '#F2F7FF', borderRadius: 18, borderWidth: 3, bottom: -10, height: 36, justifyContent: 'center', position: 'absolute', right: -10, width: 36 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -5 },
  service: { padding: 5, width: '25%' },
  serviceCard: { alignItems: 'center', backgroundColor: color.white, borderRadius: 20, boxShadow: soft, flexGrow: 1, gap: 3, minHeight: 124, paddingHorizontal: 3, paddingVertical: 14 },
  serviceIcon: { borderRadius: 27, height: 54, marginBottom: 6, width: 54 },
  servicePicture: { height: 34, width: 34 },
  serviceName: { color: color.text, fontSize: 13, fontWeight: '600' },
  serviceNameSmall: { fontSize: 11.5 },
  serviceNote: { color: color.sub, fontSize: 10.5, lineHeight: 14, textAlign: 'center' },
  drawn: { alignItems: 'center', backgroundColor: color.tint, justifyContent: 'center' },
  specialty: { alignItems: 'center', gap: 7, width: 80 },
  round: { borderRadius: 32, height: 64, width: 64 },
  tileName: { color: color.text, fontSize: 12, fontWeight: '600', lineHeight: 15, textAlign: 'center' },
  list: { gap: 12 },
  promises: { gap: 14 },
  promise: { borderRadius: 14, height: 40, width: 40 },
})
