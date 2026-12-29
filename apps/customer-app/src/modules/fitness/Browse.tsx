import { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { facilities, venueSchema, venueTypeNames, venueTypes } from '@shared/contracts/fitness'
import type { Activity, VenueDto, VenueType } from '@shared/contracts/fitness'
import { serviceIds, serviceNames } from '@shared/contracts/fitness/services'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Appear, Icon, Label } from '../../ui'
import { whenOf } from './Bookings'
import { activityOf, BANNER_RATIO, bannerPlace, columnsFor, describeMembership, fullDay, nextStep, noVenueFilter, pickVenues, plural, sorts, sortVenues, splitBookings } from './model'
import type { Sort, VenueFilter } from './model'
import { Body, box, Btn, Chip, Failed, Header, icons, Notice, Option, Photo, Press, Sheet, Skeletons, letters, text, useWidth, v, Words } from './parts'
import { useFitness } from './store'
import { SearchBar, Top } from './Top'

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
  const { onClose, open, place, saved, tabSpace } = useFitness()
  const { bottom } = useSafeAreaInsets()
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
  const [more, setMore] = useState(noVenueFilter)
  const set = (part: Partial<VenueFilter>) => setMore((now) => ({ ...now, ...part }))
  const shown = sortVenues(pickVenues(data ?? [], more).filter(({ id }) => !onlySaved || saved.includes(id)), sort)
  const isFiltered = more !== noVenueFilter || type !== undefined || onlySaved || sort !== 'near'

  return (
    <>
      <Top onBack={onClose} title="Fitness & Sports" />
      <SearchBar isFiltered={isFiltered} label="Search gyms, classes" onChange={setQuery} onFilter={() => setIsFiltering(true)} value={query} />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + tabSpace + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {search === '' && (
          <>
            <PassCard />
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
          <Label style={text.strong}>Offers</Label>
          <View style={styles.wrap}>
            {serviceIds.map((id) => <Chip key={id} label={serviceNames[id]} on={more.service === id} onPress={() => set({ service: more.service === id ? '' : id })} />)}
          </View>
          <Label style={text.strong}>Has</Label>
          <View style={styles.wrap}>
            {facilities.map((name) => <Chip key={name} label={name} on={more.facilities.includes(name)} onPress={() => set({ facilities: more.facilities.includes(name) ? more.facilities.filter((one) => one !== name) : [...more.facilities, name] })} />)}
          </View>
          <Label style={text.strong}>Price for a month</Label>
          <View style={styles.wrap}>
            {[0, 100_000, 200_000, 300_000].map((paise) => <Chip key={paise} label={paise ? `Up to ${rupees(paise)}` : 'Any'} on={more.maxPaise === paise} onPress={() => set({ maxPaise: paise })} />)}
          </View>
          <Label style={text.strong}>Rating</Label>
          <View style={styles.wrap}>
            {[0, 3, 4].map((stars) => <Chip key={stars} label={stars ? `${stars} and more` : 'Any'} on={more.minRating === stars} onPress={() => set({ minRating: stars })} />)}
          </View>
          <Option label="Open now" on={more.isOpenNow} onPress={() => set({ isOpenNow: !more.isOpenNow })} role="checkbox" />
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

/** The running membership stands first: whoever is at the door needs it at once. */
function PassCard() {
  const { memberships, open } = useFitness()
  const pass = memberships.data?.find(({ status }) => status === 'active' || status === 'frozen')
  if (!pass) return null
  return (
    <Press accessibilityLabel={`${pass.venue.name}, ${pass.plan.name}, show QR`} onPress={() => open({ id: pass.id, name: 'membership' })} style={box.card}>
      <View style={box.between}>
        <View style={box.fill}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{pass.venue.name}</Label>
          <Words style={text.small}>{pass.plan.name} · {describeMembership(pass).label} · until {fullDay(pass.endDay)}</Words>
          <Words style={text.small}>{plural(pass.daysLeft, 'day')} left</Words>
        </View>
        <View style={styles.link}>
          <Icon size={18} source={icons.scan} tint={v.teal} />
          <Label style={styles.linkText}>Show QR</Label>
        </View>
      </View>
    </Press>
  )
}

/** The next booking over the banner of its activity, or an invitation when there is none. */
function NextCard() {
  const { bookings, open, picture, reset } = useFitness()
  const next = splitBookings(bookings.data ?? []).upcoming[0]
  const step = next && nextStep(next)
  const title = next ? (next.session?.name ?? next.venue.name) : 'Move your way'
  const [size, setSize] = useState({ height: 0, width: 0 })
  return (
    <Press
      accessibilityLabel={next ? `${title}, ${whenOf(next)}, ${step!.button}` : 'Find a class'}
      onPress={() => (next ? open({ id: next.id, name: 'booking' }) : reset({ name: 'classes' }))}
    >
      {/* The words make the card as high as they need, also with large letters. The picture then follows its size. */}
      <View
        onLayout={({ nativeEvent: { layout } }) => setSize({ height: Math.round(layout.height), width: Math.round(layout.width) })}
        style={[styles.next, { minHeight: size.width / BANNER_RATIO }]}
      >
        <Banner size={size} uri={picture(next ? activityOf(next) : 'crossfit')?.banner ?? ''} />
        <View style={styles.nextWords}>
          <Label style={styles.nextTop}>{step?.title ?? 'FIND YOUR CLASS'}</Label>
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.nextTitle}>{title}</Label>
          <Label style={styles.nextWhen}>{next ? whenOf(next).replace(', ', ' · ') : 'Yoga, Zumba, CrossFit'}</Label>
          <View style={styles.nextButton}>
            {step?.button === 'Check in' && <Icon size={18} source={icons.scan} tint={v.deep} />}
            <Label style={styles.nextButtonText}>{step?.button ?? 'See classes'}</Label>
          </View>
        </View>
      </View>
    </Press>
  )
}
/** Without a picture the card is simply dark. */
const Banner = ({ uri, size: { height, width } }: { uri: string; size: { height: number; width: number } }) =>
  uri && width ? <Photo style={[styles.banner, bannerPlace(width, height)]} uri={uri} /> : null

/** The first page shows this many, as two rows. */
const FIRST = 8

function Activities() {
  const { activities, open } = useFitness()
  if (!activities.length) return null
  return (
    <View>
      <Head icon={icons.open} label="View all" onPress={() => open({ name: 'activities' })} title="Explore activities" />
      <Tiles activities={activities.slice(0, FIRST)} />
    </View>
  )
}

function Tiles({ activities }: { activities: readonly Activity[] }) {
  const { open, reset } = useFitness()
  const { onLayout, width } = useWidth()
  const go = ({ id }: Activity) => {
    if (id === 'gym') open({ name: 'gyms' })
    else if (id === 'trainer') open({ name: 'trainers' })
    else if (id === 'court') open({ name: 'courts' })
    else reset({ id, name: 'classes' })
  }
  return (
      <View onLayout={onLayout} style={styles.grid}>
        {activities.map((one, i) => (
          <View key={one.id} style={[styles.cell, { width: `${100 / columnsFor(width).tiles}%` }]}>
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

/** Cards side by side, two in a row on a phone. */
function Venues({ venues }: { venues: readonly VenueDto[] }) {
  const { onLayout, width } = useWidth()
  return (
    <View onLayout={onLayout} style={styles.pairs}>
      {venues.map((venue) => (
        <View key={venue.id} style={[styles.cell, { width: `${100 / columnsFor(width).cards}%` }]}>
          <VenueCard venue={venue} />
        </View>
      ))}
    </View>
  )
}

function VenueCard({ venue }: { venue: VenueDto }) {
  const { open, saved, toggleSaved } = useFitness()
  const isSaved = saved.includes(venue.id)
  const facts = [venue.area || venue.city, venue.distanceKm === null ? '' : `${venue.distanceKm}\u00A0km`].filter(Boolean)
  const [price, per] = venue.fromPaise !== null ? [venue.fromPaise, '/month'] : [venue.dayPassPaise, '/day']
  return (
    <View style={styles.venue}>
      <Press accessibilityLabel={venue.name} onPress={() => open({ id: venue.id, name: 'venue' })}>
        <Photo style={styles.photo} uri={venue.image} />
        <View style={styles.words}>
          <Label adjustsFontSizeToFit={false} numberOfLines={2} style={styles.name}>{venue.name}</Label>
          <Words>{facts.join(' · ')}</Words>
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
  content: { gap: 18, padding: 16, paddingTop: 14 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  head: { marginBottom: 2 },
  headTitle: { ...letters.heading, color: v.text, flexShrink: 1 },
  link: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  linkText: { ...letters.link, color: v.teal },

  next: { backgroundColor: v.deep, borderRadius: 22, justifyContent: 'center', overflow: 'hidden' },
  banner: { position: 'absolute' },
  nextWords: { gap: 2, paddingLeft: 18, paddingVertical: 14, width: '56%' },
  nextTop: { ...letters.heroLabel, color: v.lime },
  nextTitle: { ...letters.heroTitle, color: v.white },
  nextWhen: { ...letters.heroText, color: '#FFFFFFE6' },
  nextButton: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: v.lime, borderRadius: 18, flexDirection: 'row', gap: 6, marginTop: 7, maxWidth: '100%', minHeight: 34, paddingHorizontal: 16, paddingVertical: 5 },
  nextButtonText: { ...letters.button, color: v.deep },

  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, marginTop: 8, rowGap: 12 },
  cell: { paddingHorizontal: 5 },
  tile: { aspectRatio: 480 / 416, borderRadius: 18, width: '100%' },
  tileName: { ...letters.tile, color: v.text, marginTop: 6, textAlign: 'center' },

  pairs: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 12 },
  // As high as the one beside it, also when only one name takes two lines.
  venue: { flexGrow: 1, backgroundColor: v.white, borderColor: v.line, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  photo: { aspectRatio: 1.7, width: '100%' },
  words: { gap: 2, padding: 11 },
  name: { ...letters.cardName, color: v.text },
  price: { ...letters.price, color: v.text },
  heart: { alignItems: 'center', backgroundColor: '#11182766', borderRadius: 16, height: 32, justifyContent: 'center', position: 'absolute', right: 8, top: 8, width: 32 },
})
