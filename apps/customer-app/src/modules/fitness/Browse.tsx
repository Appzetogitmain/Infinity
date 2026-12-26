import { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { venueSchema, venueTypeNames, venueTypes } from '@shared/contracts/fitness'
import type { Activity, VenueDto, VenueType } from '@shared/contracts/fitness'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { lineOf, titleOf, upToBuilding } from '../../places'
import { Appear, Icon, Label } from '../../ui'
import { whenOf } from './Bookings'
import { activityOf, nextStep, sorts, sortVenues, splitBookings } from './model'
import type { Sort } from './model'
import { Body, box, Btn, Chip, Failed, Header, icons, Notice, Option, Photo, Press, Sheet, Skeletons, text, v, Words } from './parts'
import { useFitness } from './store'

const listSchema = z.array(venueSchema)

/** The venues near the customer. Kept, so the map and the list of gyms open at once. */
export function useVenues(search = '', type?: VenueType) {
  const { place } = useFitness()
  const near = place ? `&latitude=${place.latitude}&longitude=${place.longitude}` : ''
  const path = `/fitness/venues?search=${encodeURIComponent(search)}${type ? `&venueType=${type}` : ''}${near}`
  const load = useCallback(() => api(path, listSchema), [path])
  return useLoad(load, 0, path)
}

/** The first page: where the customer is, search, what comes next, the activities, and the places near them. */
export function Browse() {
  const { onClose, onLocation, onNotifications, open, place, saved, tabSpace } = useFitness()
  const { bottom, top } = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [type, setType] = useState<VenueType>()
  const [sort, setSort] = useState<Sort>('near')
  const [onlySaved, setOnlySaved] = useState(false)
  const [isFiltering, setIsFiltering] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350)
    return () => clearTimeout(timer)
  }, [query])
  const { data, error, isLoading, reload } = useVenues(search, type)
  const shown = sortVenues((data ?? []).filter(({ id }) => !onlySaved || saved.includes(id)), sort)
  const isFiltered = type !== undefined || onlySaved || sort !== 'near'

  return (
    <>
      <View style={[styles.top, { paddingTop: top + 8 }]}>
        <Press accessibilityLabel="Back" hitSlop={12} onPress={onClose}>
          <Icon size={26} source={icons.back} tint={v.text} />
        </Press>
        <View style={box.fill}>
          <Label accessibilityRole="header" style={styles.title}>Fitness & Sports</Label>
          <Press accessibilityLabel="Change your location" hitSlop={8} onPress={onLocation} style={styles.where}>
            <Icon size={15} source={icons.pin} tint={v.teal} />
            <Label adjustsFontSizeToFit={false} style={styles.place}>
              {place ? upToBuilding('label' in place ? titleOf(place) : lineOf(place)) : 'Choose your location'}
            </Label>
            <Icon size={14} source={icons.chevron} tint={v.teal} />
          </Press>
        </View>
        <Press accessibilityLabel="Notifications" hitSlop={10} onPress={onNotifications}>
          <Icon size={26} source={icons.bell} tint={v.text} />
        </Press>
      </View>
      <View style={styles.search}>
        <Icon size={20} source={icons.search} tint={v.text} />
        <TextInput
          accessibilityLabel="Search gyms, studios and classes"
          autoCorrect={false}
          cursorColor={v.teal}
          maxLength={60}
          onChangeText={setQuery}
          placeholder="Search gyms, sports, classes"
          placeholderTextColor={v.sub}
          returnKeyType="search"
          style={styles.input}
          value={query}
        />
        {query !== '' && (
          <Press accessibilityLabel="Clear search" hitSlop={8} onPress={() => setQuery('')}>
            <Icon size={18} source={icons.close} tint={v.sub} />
          </Press>
        )}
        <View style={styles.rule} />
        <Press accessibilityLabel={isFiltered ? 'Filter, in use' : 'Filter'} hitSlop={8} onPress={() => setIsFiltering(true)}>
          <Icon size={22} source={icons.filter} tint={isFiltered ? v.teal : v.text} />
          {isFiltered && <View style={styles.dot} />}
        </Press>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {search === '' && (
          <>
            <NextCard />
            <Activities />
          </>
        )}
        <Head
          icon={icons.pin}
          label="Map"
          onPress={shown.length ? () => open({ name: 'map' }) : undefined}
          title={search ? 'Results' : onlySaved ? 'Your saved places' : place ? 'Near you' : 'Gyms and studios'}
        />
        {isLoading ? (
          <Skeletons count={2} height={220} />
        ) : error && !data ? (
          <Failed error={error} onRetry={() => void reload()} />
        ) : shown.length ? (
          <Venues venues={shown} />
        ) : (
          <Notice
            body={onlySaved ? 'Tap the heart on a gym to keep it here.' : search || type ? 'Try another word or filter.' : 'New places are joining. Please check again soon.'}
            title={onlySaved ? 'Nothing saved yet' : 'No gyms found here'}
          />
        )}
      </ScrollView>

      {isFiltering && (
        <Sheet footer={<Btn label="Show places" onPress={() => setIsFiltering(false)} />} onClose={() => setIsFiltering(false)} title="Filter and sort">
          <Label style={text.strong}>Type</Label>
          <View style={styles.wrap}>
            <Chip label="All" on={!type} onPress={() => setType(undefined)} />
            {venueTypes.map((id) => <Chip key={id} label={venueTypeNames[id]} on={type === id} onPress={() => setType(id)} />)}
          </View>
          <Label style={text.strong}>Sort by</Label>
          <View style={styles.wrap}>
            {sorts.map(([id, name]) => <Chip key={id} label={name} on={sort === id} onPress={() => setSort(id)} />)}
          </View>
          <Option label="Only places I saved" on={onlySaved} onPress={() => setOnlySaved(!onlySaved)} role="checkbox" />
        </Sheet>
      )}
    </>
  )
}

/** The name of a part of the page, with a link at its end. */
function Head({ title, label, icon, onPress }: { title: string; label: string; icon: number; onPress?: (() => void) | undefined }) {
  return (
    <View style={[box.between, styles.head]}>
      <Label accessibilityRole="header" style={styles.headTitle}>{title}</Label>
      {onPress && (
        <Press accessibilityLabel={`${label}, ${title}`} hitSlop={10} onPress={onPress} style={styles.link}>
          {label === 'Map' && <Icon size={17} source={icon} tint={v.teal} />}
          <Label style={styles.linkText}>{label}</Label>
          {label !== 'Map' && <Icon size={16} source={icon} tint={v.teal} />}
        </Press>
      )}
    </View>
  )
}

/** The next booking over the banner of its activity, or an invitation when there is none. */
function NextCard() {
  const { bookings, open, picture, reset } = useFitness()
  const next = splitBookings(bookings.data ?? []).upcoming[0]
  const step = next && nextStep(next)
  const title = next ? (next.session?.name ?? next.venue.name) : 'Move your way'
  return (
    <Press
      accessibilityLabel={next ? `${title}, ${whenOf(next)}, ${step!.button}` : 'Find a class'}
      onPress={() => (next ? open({ id: next.id, name: 'booking' }) : reset({ name: 'classes' }))}
      style={styles.next}
    >
      <Banner uri={picture(next ? activityOf(next) : 'crossfit')?.banner ?? ''} />
      <View style={styles.nextWords}>
        <Label style={styles.nextTop}>{step?.title ?? 'FIND YOUR CLASS'}</Label>
        <Label numberOfLines={2} style={styles.nextTitle}>{title}</Label>
        <Label style={styles.nextWhen}>{next ? whenOf(next).replace(', ', ' · ') : 'Yoga, Zumba, CrossFit'}</Label>
        <View style={styles.nextButton}>
          {step?.button === 'Check in' && <Icon size={18} source={icons.scan} tint={v.deep} />}
          <Label style={styles.nextButtonText}>{step?.button ?? 'See classes'}</Label>
        </View>
      </View>
    </Press>
  )
}
/** Without a picture the card is simply dark. */
const Banner = ({ uri }: { uri: string }) => (uri ? <Photo style={styles.banner} uri={uri} /> : null)

/** The first page shows this many, as two rows. */
const FIRST = 8

function Activities() {
  const { activities, open } = useFitness()
  if (!activities.length) return null
  return (
    <View>
      <Head icon={icons.open} label="View all" onPress={activities.length > FIRST ? () => open({ name: 'activities' }) : undefined} title="Explore activities" />
      <Tiles activities={activities.slice(0, FIRST)} />
    </View>
  )
}

export function AllActivities() {
  const { activities, back } = useFitness()
  return (
    <>
      <Header onBack={back} title="Activities" />
      <Body>
        <Tiles activities={activities} isBig />
      </Body>
    </>
  )
}

function Tiles({ activities, isBig = false }: { activities: readonly Activity[]; isBig?: boolean }) {
  const { open, reset } = useFitness()
  const go = ({ id }: Activity) => {
    if (id === 'gym') open({ name: 'gyms' })
    else if (id === 'trainer') open({ name: 'trainers' })
    else if (id === 'court') open({ name: 'courts' })
    else reset({ id, name: 'classes' })
  }
  return (
      <View style={styles.grid}>
        {activities.map((one, i) => (
          <View key={one.id} style={isBig ? styles.third : styles.quarter}>
            <Appear delay={i * 40}>
              <Press accessibilityLabel={one.name} onPress={() => go(one)}>
                <Photo style={styles.tile} uri={one.image} />
                <Label style={styles.tileName}>{one.name}</Label>
              </Press>
            </Appear>
          </View>
        ))}
      </View>
  )
}

/** All gyms, opened from their tile. */
export function Gyms() {
  const { back } = useFitness()
  const { data, error, reload } = useVenues('', 'gym')
  return (
    <>
      <Header onBack={back} title="Gyms" />
      <Body>
        {data?.length ? <Venues venues={data} /> : data ? <Notice title="No gyms found here" /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Skeletons height={220} />}
      </Body>
    </>
  )
}

/** Cards side by side, two in a row. */
const Venues = ({ venues }: { venues: readonly VenueDto[] }) => (
  <View style={styles.pairs}>
    {venues.map((venue) => (
      <View key={venue.id} style={styles.half}>
        <VenueCard venue={venue} />
      </View>
    ))}
  </View>
)

function VenueCard({ venue }: { venue: VenueDto }) {
  const { open, saved, toggleSaved } = useFitness()
  const isSaved = saved.includes(venue.id)
  const facts = [venue.ratingCount ? venue.rating.toFixed(1) : 'New', venue.distanceKm === null ? venue.area || venue.city : `${venue.distanceKm} km`]
  const [price, per] = venue.fromPaise !== null ? [venue.fromPaise, '/month'] : [venue.dayPassPaise, '/day']
  return (
    <View style={styles.venue}>
      <Press accessibilityLabel={venue.name} onPress={() => open({ id: venue.id, name: 'venue' })}>
        <Photo style={styles.photo} uri={venue.image} />
        <View style={styles.words}>
          <Label adjustsFontSizeToFit={false} style={styles.name}>{venue.name}</Label>
          <View style={styles.facts}>
            <Icon size={14} source={icons.star} tint={v.star} />
            <Words>{facts.join(' · ')}</Words>
          </View>
          <Label style={styles.price}>{price ? `${rupees(Math.round(price / 100) * 100)}${per}` : 'Classes'}</Label>
        </View>
      </Press>
      <Press
        accessibilityLabel={isSaved ? `Remove ${venue.name} from saved` : `Save ${venue.name}`}
        bounce
        hitSlop={8}
        onPress={() => toggleSaved(venue.id)}
        style={styles.heart}
      >
        <Icon size={20} source={isSaved ? icons.heartFull : icons.heart} tint={isSaved ? v.danger : v.white} />
      </Press>
    </View>
  )
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingBottom: 10, paddingHorizontal: 16 },
  title: { color: v.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  where: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 5, maxWidth: '100%' },
  place: { color: v.teal, flexShrink: 1, fontSize: 14, fontWeight: '600' },
  search: { alignItems: 'center', backgroundColor: v.field, borderRadius: 16, flexDirection: 'row', gap: 10, height: 50, marginHorizontal: 16, paddingHorizontal: 14 },
  input: { color: v.text, flex: 1, fontSize: 15, height: 50, padding: 0 },
  rule: { backgroundColor: '#C9CDD3', height: 24, width: 1 },
  dot: { backgroundColor: v.teal, borderRadius: 4, height: 8, position: 'absolute', right: -2, top: -2, width: 8 },
  content: { gap: 18, padding: 16, paddingTop: 14 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  head: { marginBottom: 2 },
  headTitle: { color: v.text, flexShrink: 1, fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  link: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  linkText: { color: v.teal, fontSize: 15, fontWeight: '700' },

  next: { aspectRatio: 1080 / 402, backgroundColor: v.deep, borderRadius: 22, justifyContent: 'center', minHeight: 146, overflow: 'hidden', width: '100%' },
  banner: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  nextWords: { gap: 2, paddingLeft: 18, width: '56%' },
  nextTop: { color: v.lime, fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  nextTitle: { color: v.white, fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  nextWhen: { color: '#FFFFFFE6', fontSize: 13, fontWeight: '500' },
  nextButton: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: v.lime, borderRadius: 18, flexDirection: 'row', gap: 6, height: 34, marginTop: 7, paddingHorizontal: 16 },
  nextButtonText: { color: v.deep, fontSize: 14, fontWeight: '800' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, marginTop: 8, rowGap: 12 },
  quarter: { paddingHorizontal: 5, width: '25%' },
  third: { paddingHorizontal: 5, width: '33.33%' },
  tile: { aspectRatio: 480 / 416, borderRadius: 18, width: '100%' },
  tileName: { color: v.text, fontSize: 13, fontWeight: '600', marginTop: 6, textAlign: 'center' },

  pairs: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 12 },
  half: { paddingHorizontal: 5, width: '50%' },
  venue: { backgroundColor: v.white, borderColor: v.line, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  photo: { aspectRatio: 1.7, width: '100%' },
  words: { gap: 2, padding: 11 },
  name: { color: v.text, fontSize: 15, fontWeight: '700' },
  facts: { alignItems: 'center', flexDirection: 'row', gap: 5 },
  price: { color: v.text, fontSize: 16, fontWeight: '800' },
  heart: { alignItems: 'center', backgroundColor: '#11182766', borderRadius: 16, height: 32, justifyContent: 'center', position: 'absolute', right: 8, top: 8, width: 32 },
})
