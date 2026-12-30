import { useCallback } from 'react'
import { RefreshControl, ScrollView, StatusBar, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { HealthcareBanner, HomeSection, ServiceId, Specialty } from '@shared/contracts/healthcare'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { titleOf } from '../../places'
import { Icon, Label } from '../../ui'
import { doctorList, offerList, placeList } from './Browse'
import { DoctorCard, OfferCard, PlaceCard } from './cards'
import { searchQuery } from './model'
import { Banners, Bone, Emergency, Failed, Notice, Photo, Press, SectionHead, Words, box, color, icons, serviceIcons, specialtyIcons, text } from './parts'
import { useHealthcare } from './store'

/** How many of a list the first page shows. */
const FEW = 4

/** The first page: an admin writes its words, banners, pictures and order. */
export function Home({ isInFront }: { isInFront: boolean }) {
  const { banners, features, home, lists, nameOf, onClose, open, reloadHome, user } = useHealthcare()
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

  const go = (id: ServiceId) => open(id === 'ambulances' || id === 'records' ? { name: id } : { list: id, name: 'browse' })
  const opens = ({ linkType, linkValue }: HealthcareBanner) => {
    if (linkType === 'none') return undefined
    if (linkType === 'service') {
      const id = linkValue as ServiceId
      // Nothing opens that this server does not offer.
      if ((id === 'records' && !features.records) || (id === 'online' && !features.onlineConsultation && !features.chat)) return undefined
      return () => go(id)
    }
    if (linkType === 'specialty') return () => open({ list: 'doctors', name: 'browse', specialty: linkValue as Specialty })
    return () => open({ id: linkValue, name: linkType })
  }
  const tiles = home.services.filter(({ id, isShown }) => isShown && (id === 'records' ? features.records : id === 'ambulances' || lists.some((one) => one === id)))
  const specialties = home.specialties.filter(({ isShown }) => isShown)

  const show = (id: HomeSection, title: string) => {
    switch (id) {
      case 'services':
        return tiles.length > 0 && (
          <>
            <SectionHead title={title} />
            <View style={styles.grid}>
              {tiles.map((one) => (
                <Press accessibilityLabel={one.name} key={one.id} onPress={() => go(one.id)} style={styles.service}>
                  {one.image ? <Photo icon={serviceIcons[one.id]} style={styles.serviceIcon} uri={one.image} /> : <View style={[styles.serviceIcon, styles.drawn]}><Icon size={28} source={serviceIcons[one.id]} tint={color.brand} /></View>}
                  <Words style={styles.tileName}>{one.name}</Words>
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

  return (
    <>
      {isInFront && <StatusBar barStyle="light-content" />}
      <ScrollView
        contentContainerStyle={styles.page}
        refreshControl={<RefreshControl onRefresh={() => void Promise.all([reload(), reloadHome()])} progressViewOffset={top} refreshing={false} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { paddingTop: top + 10 }]}>
          <View style={[styles.glow, styles.glowBig]} />
          <View style={[styles.glow, styles.glowSmall]} />
          <View style={box.row}>
            <HeroButton icon={icons.arrow} label="Back" onPress={onClose} />
            <View style={box.fill}>
              <Label accessibilityRole="header" style={styles.title}>{home.title}</Label>
              {user.place && <Label adjustsFontSizeToFit={false} style={styles.where}>{titleOf(user.place)}</Label>}
            </View>
            {features.records && <HeroButton icon={icons.document} label="My medical records" onPress={() => open({ name: 'records' })} />}
            <HeroButton icon={icons.calendar} label="My appointments" onPress={() => open({ name: 'appointments' })} />
          </View>
          {home.subtitle !== '' && <Words style={styles.subtitle}>{home.subtitle}</Words>}
          <Press accessibilityLabel={home.searchHint} onPress={() => open({ list: 'doctors', name: 'browse' })} style={styles.search}>
            <Icon size={20} source={icons.search} tint={color.brand} />
            <Label style={styles.searchText}>{home.searchHint}</Label>
          </Press>
        </View>
        <View style={styles.body}>
          <Emergency onAmbulances={() => open({ name: 'ambulances' })} />
          {home.sections.map(({ id, isShown, title }) => {
            const part = isShown && show(id, title)
            return part ? <View key={id}>{part}</View> : null
          })}
          {isListed && !data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <View accessibilityLabel="Loading" accessible style={styles.list}><Bone height={150} radius={22} /><Bone height={150} radius={22} /></View>)}
          {isListed && data && data.doctors.length + data.offers.length + data.places.length === 0 && <Notice body={user.place ? 'Choose another place on the home page, or look again later.' : 'Look again later.'} title="No doctors listed nearby yet" />}
        </View>
      </ScrollView>
    </>
  )
}

const withPress = (onPress: (() => void) | undefined) => (onPress ? { onPress } : {})

const HeroButton = ({ icon, label, onPress }: { icon: number; label: string; onPress: () => void }) => (
  <Press accessibilityLabel={label} hitSlop={6} onPress={onPress} style={styles.heroButton}><Icon size={20} source={icon} tint={color.white} /></Press>
)

const styles = StyleSheet.create({
  page: { paddingBottom: 32 },
  hero: { backgroundColor: color.brand, borderBottomLeftRadius: 30, borderBottomRightRadius: 30, gap: 14, overflow: 'hidden', paddingBottom: 22, paddingHorizontal: 16 },
  glow: { backgroundColor: '#FFFFFF14', borderRadius: 999, position: 'absolute' },
  glowBig: { height: 240, right: -70, top: -90, width: 240 },
  glowSmall: { bottom: -70, height: 150, left: -40, width: 150 },
  heroButton: { alignItems: 'center', backgroundColor: '#FFFFFF29', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  title: { color: color.white, fontSize: 21, fontWeight: '800' },
  where: { color: '#E3EDFF', fontSize: 12, fontWeight: '500' },
  subtitle: { color: color.white, fontSize: 15, fontWeight: '500', lineHeight: 21 },
  search: { alignItems: 'center', backgroundColor: color.white, borderRadius: 18, flexDirection: 'row', gap: 10, height: 52, paddingHorizontal: 16 },
  searchText: { color: color.sub, flex: 1, fontSize: 14, fontWeight: '500' },
  body: { gap: 14, padding: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  service: { alignItems: 'center', gap: 7, paddingHorizontal: 3, width: '25%' },
  serviceIcon: { borderRadius: 20, height: 62, width: 62 },
  drawn: { alignItems: 'center', backgroundColor: color.tint, justifyContent: 'center' },
  specialty: { alignItems: 'center', gap: 7, width: 80 },
  round: { borderRadius: 32, height: 64, width: 64 },
  tileName: { color: color.text, fontSize: 12, fontWeight: '600', lineHeight: 15, textAlign: 'center' },
  list: { gap: 12 },
  promises: { gap: 14 },
  promise: { borderRadius: 14, height: 40, width: 40 },
})
