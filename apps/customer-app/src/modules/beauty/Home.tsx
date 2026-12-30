/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Image, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { appointmentSchema, beautyBannersSchema, salonSchema, serviceCategories } from '@shared/contracts/beauty'
import type { BeautyBanner, ServiceCategory } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import { lineOf, titleOf, upToBuilding } from '../../places'
import { Banners } from './Banners'
import { categoryNames, dateOf, describe, isOpen, popularFirst, showWhen } from './model'
import { Button, Chips, Failed, Header, Icon, Label, NextVisit, Notice, Option, PartHead, Press, Sheet, SkeletonList, Words, box, categoryIcons, color, icons, isCategory, serif, shade, text, useTop, useWide } from './parts'
import { SalonCard } from './SalonCard'
import { SalonTile, columnsOn, shares } from './SalonTile'
import { useBeauty } from './store'

const listSchema = z.array(salonSchema)
const visitsSchema = z.array(appointmentSchema)
const fetchVisits = () => api('/beauty/appointments?limit=20', visitsSchema)
const fetchBanners = () => api('/beauty/banners', beautyBannersSchema)
const whoOptions = [[undefined, 'Everyone'], ['women', 'Women'], ['men', 'Men']] as const
type Filters = { serves?: 'women' | 'men' | undefined; atHome: boolean; isRated: boolean }
const noFilters: Filters = { atHome: false, isRated: false }
/** How many salons the first page shows until "See All". */
const FEW = 6
const HERO = 184
/** The room for the title beside the picture. */
const WORDS_WIDE = 108

/** The first page: salons near the customer. */
export function Home({ isInFront, unread, onLocation, onNotifications }: { isInFront: boolean; unread: number; onLocation: (event: GestureResponderEvent) => void; onNotifications: (event: GestureResponderEvent) => void }) {
  const { user, open, onClose } = useBeauty()
  const top = useTop()
  const wide = useWide()
  const isSmall = wide < 360
  // The line under the title takes two lines there.
  const heroHigh = top + 10 + HERO + (isSmall ? 20 : 0)
  const pictureWide = heroHigh * (472 / 388)
  // On a small phone her face starts beside the words, and the edge of the picture is cut.
  const pictureAt = wide - pictureWide < WORDS_WIDE ? { left: WORDS_WIDE } : { right: 0 }
  /** Keeps the last row of the grid on the left. */
  const emptyTiles = (count: number) => Array.from({ length: (columnsOn(wide) - (count % columnsOn(wide))) % columnsOn(wide) }, (_, i) => <View key={i} style={{ width: shares[columnsOn(wide)] }} />)
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<ServiceCategory>()
  const [filters, setFilters] = useState(noFilters)
  const [isFiltering, setFiltering] = useState(false)
  const [today] = useState(() => dateOf(Date.now()))
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 400)
    return () => clearTimeout(timer)
  }, [typed])

  const { place } = user
  const path = salonsPath({ ...filters, category, place, search })
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, isLoading, reload } = useLoad(load, 0, path)
  const banners = useLoad(fetchBanners, 0, 'beauty-banners')
  const visits = useLoad(fetchVisits, isInFront ? 30_000 : 0, 'beauty-visits')
  // The one that comes first.
  const next = visits.data?.filter(({ status }) => isOpen(status)).sort((a, b) => a.startAt.localeCompare(b.startAt))[0]

  const isFiltered = filters.atHome || filters.isRated || filters.serves !== undefined
  // Somebody who looks for something gets every answer, the nearest first.
  const isAsked = isFiltered || search !== '' || category !== undefined
  const salons = data && (isAsked ? data : popularFirst(data).slice(0, FEW))
  const where = place ? upToBuilding('label' in place ? titleOf(place) : lineOf(place)) : user.city
  const openBanner = ({ linkType, linkValue }: BeautyBanner) => {
    if (linkType === 'salon') return open({ id: linkValue, name: 'salon' })
    if (!isCategory(linkValue)) return
    setCategory(linkValue)
    scroll.current?.scrollTo({ y: 0 })
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={[styles.page, next && styles.withNext]}
        keyboardShouldPersistTaps="handled"
        ref={scroll}
        refreshControl={<RefreshControl colors={[color.brand]} onRefresh={() => void Promise.all([reload(), banners.reload()])} refreshing={false} tintColor={color.brand} />}
      >
        <View style={[styles.hero, { height: heroHigh }]}>
          <Image accessible={false} source={require('./images/hero.webp')} style={[styles.picture, pictureAt, { height: heroHigh, width: pictureWide }]} />
          <View style={[styles.topRow, { paddingTop: top + 20 }]}>
            <Press accessibilityLabel="Back to all services" hitSlop={8} onPress={onClose}>
              <View style={styles.back}><Icon size={20} source={icons.chevron} tint={color.navy} /></View>
            </Press>
            <Press accessibilityLabel={`Your place: ${where ?? 'not set'}. Change`} hitSlop={8} onPress={onLocation} style={styles.place}>
              <Icon size={17} source={icons.pin} tint={color.brand} />
              <Label adjustsFontSizeToFit={false} style={styles.placeText}>{where ?? 'Set location'}</Label>
              <Icon size={15} source={icons.chevron} tint={color.navy} />
            </Press>
            <Press accessibilityLabel="Your wishlist" hitSlop={5} onPress={() => open({ name: 'saved' })} style={styles.round}>
              <Icon size={17} source={icons.heart} tint={color.navy} />
            </Press>
            <Press accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'} hitSlop={5} onPress={onNotifications} style={styles.round}>
              <Icon size={17} source={icons.bell} tint={color.navy} />
              {unread > 0 && <View style={styles.dot} />}
            </Press>
          </View>
          <View style={styles.heroWords}>
            <Words style={[styles.title, isSmall && styles.titleSmall]}>{'Beauty &\nSalon'}</Words>
            <Words style={styles.motto}>Be Your Most Beautiful Self ✨</Words>
          </View>
        </View>

        <View style={styles.search}>
          <Icon size={18} source={icons.search} tint={color.navy} />
          <TextInput
            accessibilityLabel="Search a salon, service or area"
            cursorColor={color.brand}
            maxFontSizeMultiplier={1.2}
            maxLength={60}
            onChangeText={setTyped}
            placeholder="Search a salon, service or area..."
            placeholderTextColor="#8A90A0"
            returnKeyType="search"
            style={styles.input}
            value={typed}
          />
          {typed !== '' && (
            <Press accessibilityLabel="Clear the search" hitSlop={8} onPress={() => setTyped('')}><Icon size={15} source={icons.close} tint={color.sub} /></Press>
          )}
          <View style={styles.bar} />
          <Press accessibilityLabel={isFiltered ? 'Filters, some are on' : 'Filters'} hitSlop={10} onPress={() => setFiltering(true)}>
            <Icon size={19} source={icons.filter} tint={isFiltered ? color.brand : color.navy} />
            {isFiltered && <View style={styles.filterDot} />}
          </Press>
        </View>

        <View style={styles.content}>
          <Chips>
            <Kind icon={icons.grid} label="All" on={!category} onPress={() => setCategory(undefined)} />
            {serviceCategories.map((one) => <Kind icon={categoryIcons[one]} key={one} label={categoryNames[one]} on={category === one} onPress={() => setCategory(one)} />)}
          </Chips>
          <PartHead
            right={
              !isAsked && !!data?.length && (
                <Press accessibilityLabel="See all salons" hitSlop={10} onPress={() => open({ name: 'salons', path })}><Label style={styles.all}>See all</Label></Press>
              )
            }
            title={category ? `${categoryNames[category]} Salons` : isAsked ? 'Salons for you' : 'Popular Salons'}
          />
          {isLoading ? (
            <SkeletonList heights={[190, 190]} />
          ) : !salons ? (
            <Failed error={error ?? ''} onRetry={() => void reload()} />
          ) : salons.length ? (
            <View style={styles.grid}>{salons.map((salon) => <SalonTile key={salon.id} salon={salon} />)}{emptyTiles(salons.length)}</View>
          ) : (
            <Notice body={place ? 'Try another filter, or pick another place at the top.' : 'Try another search or filter.'} icon={icons.store} title="No salons found nearby" />
          )}
          {banners.data && <Banners banners={banners.data} onPress={openBanner} />}
        </View>
      </ScrollView>
      {next && <NextVisit body={`${next.salon.name} · ${showWhen(next.startAt, today)}`} onPress={() => open({ id: next.id, name: 'visit' })} title={describe(next)} />}
      {isFiltering && (
        <FilterSheet
          filters={filters}
          onClose={() => setFiltering(false)}
          onDone={(chosen) => {
            setFilters(chosen)
            setFiltering(false)
          }}
        />
      )}
    </>
  )
}

function salonsPath({ place, search, category, serves, atHome, isRated }: Filters & { place: { latitude: number; longitude: number } | undefined; search: string; category: ServiceCategory | undefined }) {
  const query = new URLSearchParams()
  if (place) {
    query.set('latitude', String(place.latitude))
    query.set('longitude', String(place.longitude))
  }
  if (search) query.set('search', search)
  if (category) query.set('category', category)
  if (serves) query.set('serves', serves)
  if (atHome) query.set('atHome', 'true')
  if (isRated) query.set('minRating', '4')
  return `/beauty/salons?${query.toString()}`
}

function Kind({ label, icon, on, onPress }: { label: string; icon: number; on: boolean; onPress: () => void }) {
  return (
    <Press accessibilityState={{ selected: on }} onPress={onPress} style={[styles.kind, on && styles.kindOn]}>
      <Icon size={16} source={icon} tint={on ? color.white : color.navy} />
      <Label style={[styles.kindText, on && styles.kindTextOn]}>{label}</Label>
    </Press>
  )
}

function FilterSheet({ filters, onClose, onDone }: { filters: Filters; onClose: () => void; onDone: (filters: Filters) => void }) {
  const [now, setNow] = useState(filters)
  return (
    <Sheet footer={<Button label="Show salons" onPress={() => onDone(now)} />} onClose={onClose} title="Filters">
      <View accessibilityRole="radiogroup">
        <Words style={text.strong}>Salon for</Words>
        {whoOptions.map(([serves, label]) => <Option key={label} label={label} on={now.serves === serves} onPress={() => setNow({ ...now, serves })} role="radio" />)}
      </View>
      <View>
        <Words style={text.strong}>Only show</Words>
        <Option label="Salons that come to my home" on={now.atHome} onPress={() => setNow({ ...now, atHome: !now.atHome })} role="checkbox" />
        <Option label="Rated 4 and more" on={now.isRated} onPress={() => setNow({ ...now, isRated: !now.isRated })} role="checkbox" />
      </View>
    </Sheet>
  )
}

/** Every salon near the customer, the nearest first. */
export function SalonsPage({ path }: { path: string }) {
  const { back } = useBeauty()
  const load = useCallback(() => api(path, listSchema), [path])
  const { data, error, reload } = useLoad(load, 0, path)
  return (
    <>
      <Header onBack={back} title="All salons" />
      <ScrollView contentContainerStyle={box.content}>
        {!data ? (
          error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[230, 230]} />
        ) : (
          data.map((salon) => <SalonCard key={salon.id} salon={salon} />)
        )}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  page: { paddingBottom: 20 },
  withNext: { paddingBottom: 130 },
  hero: { overflow: 'hidden', ...shade(`linear-gradient(180deg, #F2F8F7 0%, ${color.mint} 100%)`) },
  picture: { bottom: 0, position: 'absolute' },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 14 },
  back: { transform: [{ rotate: '90deg' }] },
  place: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 5 },
  placeText: { color: color.text, flexShrink: 1, fontSize: 14, fontWeight: '700' },
  round: { alignItems: 'center', backgroundColor: color.white, borderRadius: 17, height: 34, justifyContent: 'center', width: 34 },
  dot: { backgroundColor: color.red, borderColor: color.white, borderRadius: 5, borderWidth: 1.5, height: 10, position: 'absolute', right: 3, top: 2, width: 10 },
  heroWords: { gap: 5, paddingLeft: 20, paddingTop: 14 },
  title: { ...serif, color: color.text, fontSize: 27, lineHeight: 33 },
  titleSmall: { fontSize: 24, lineHeight: 29 },
  motto: { color: color.text, fontSize: 12, lineHeight: 17, maxWidth: '42%' },
  search: { alignItems: 'center', backgroundColor: color.white, borderRadius: 24, boxShadow: '0px 6px 16px #12152B1A', flexDirection: 'row', gap: 10, height: 48, marginHorizontal: 16, marginTop: -22, paddingHorizontal: 16 },
  input: { color: color.text, flex: 1, fontSize: 13.5, height: 48, minWidth: 0, padding: 0 },
  bar: { backgroundColor: color.line, height: 20, width: 1 },
  filterDot: { backgroundColor: color.red, borderRadius: 4, height: 8, position: 'absolute', right: -3, top: -3, width: 8 },
  content: { gap: 16, padding: 16 },
  kind: { alignItems: 'center', backgroundColor: color.white, borderRadius: 18, boxShadow: '0px 2px 6px #12152B0F', flexDirection: 'row', gap: 7, height: 36, paddingHorizontal: 14 },
  kindOn: { backgroundColor: color.brand },
  kindText: { color: color.text, fontSize: 13, fontWeight: '600' },
  kindTextOn: { color: color.white },
  all: { color: color.brand, fontSize: 13, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
})
