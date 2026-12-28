import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native'
import type { LayoutChangeEvent } from 'react-native'
import { beautyReviewSchema, salonPageSchema, serviceCategories, shopSchema } from '@shared/contracts/beauty'
import type { SalonDto, ServiceCategory, ServiceDto, StaffDto } from '@shared/contracts/beauty'
import { z } from 'zod'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Pass, People, Reviews, ServiceCard } from './SalonParts'
import { MAX_ITEMS, asksWho, categoryNames, dateOf, duration, genderNames, hoursOn, isFromPrice, levelNames, minutesOf, nameOf, priceOf, servesNames, servicesFor, totalOf } from './model'
import type { Choice } from './model'
import { Button, Failed, Header, Icon, Label, Option, Photo, Press, Sheet, SkeletonList, Words, box, categoryIcons, color, icons, serif, text, useTop, useWide } from './parts'
import { Heart } from './SalonCard'
import { useBeauty } from './store'

const whoOptions = [[undefined, 'All'], ['women', 'Women'], ['men', 'Men']] as const
const reviewsSchema = z.array(beautyReviewSchema)
const HERO = 300
const BAR = 56
const TABS = 66
/** How far the white page goes over the photo, and its space at the top. */
const ROUND = 26
const PAD = 24

/** One salon, laid out as its service menu. Chosen services are kept here until the time is picked. */
export function SalonPage({ id }: { id: string }) {
  const { open, back } = useBeauty()
  const top = useTop()
  const load = useCallback(() => api(`/beauty/salons/${id}`, salonPageSchema), [id])
  const { data, error, reload } = useLoad(load, 0, `beauty-salon-${id}`)
  const loadReviews = useCallback(() => api(`/beauty/salons/${id}/reviews`, reviewsSchema), [id])
  const { data: reviews } = useLoad(loadReviews, 0, `beauty-reviews-${id}`)
  const loadShop = useCallback(() => api(`/beauty/salons/${id}/shop`, shopSchema), [id])
  const { data: shop } = useLoad(loadShop, 0, `beauty-shop-${id}`)
  const [picks, setPicks] = useState<Choice[]>([])
  const [choosing, setChoosing] = useState<ServiceDto>()
  const [who, setWho] = useState<'women' | 'men'>()
  const [today] = useState(() => dateOf(Date.now()))

  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  /** Heights of what stands above the menu and of each kind in it: where a kind starts is their sum. */
  const heights = useRef<{ head: number; kinds: Partial<Record<ServiceCategory, number>> }>({ head: 0, kinds: {} })
  const [isPastPhoto, setPastPhoto] = useState(false)
  const [isInMenu, setInMenu] = useState(false)
  const [current, setCurrent] = useState<ServiceCategory>()

  if (!data) {
    return (
      <>
        <Header onBack={back} title="Salon" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[240, 90, 90, 90]} />}
      </>
    )
  }
  const { salon, services, staff } = data
  const doers = (service: ServiceDto) => staff.filter(({ serviceIds }) => serviceIds.includes(service.id))
  const shown = servicesFor(services, who)
  const kinds = serviceCategories.filter((one) => shown.some(({ category }) => category === one))
  const barHeight = top + BAR
  const startOf = (kind: ServiceCategory) =>
    kinds.slice(0, kinds.indexOf(kind)).reduce((sum, one) => sum + (heights.current.kinds[one] ?? 0), HERO - ROUND + PAD + heights.current.head + (kinds.length > 1 ? TABS : 0))
  const onScroll = (y: number) => {
    setPastPhoto(y > HERO - barHeight - 24)
    const first = kinds[0]
    const line = y + barHeight + TABS
    // From the moment the tabs in the page slide under the bar.
    setInMenu(first !== undefined && line >= startOf(first))
    setCurrent([...kinds].reverse().find((kind) => startOf(kind) <= line + 24) ?? first)
  }
  const jump = (kind: ServiceCategory) => scroll.current?.scrollTo({ animated: true, y: startOf(kind) - barHeight - TABS })
  const tabs = kinds.length > 1 && <KindTabs current={current ?? kinds[0]} kinds={kinds} onPress={jump} />

  return (
    <View style={styles.page}>
      <ScrollView onScroll={(event) => onScroll(event.nativeEvent.contentOffset.y)} ref={scroll} scrollEventThrottle={16}>
        <Gallery photos={salon.photos} />
        <View style={styles.sheet}>
          <View onLayout={(event) => { heights.current.head = event.nativeEvent.layout.height }}>
            <About salon={salon} today={today} />
            {shop && shop.plans.length > 0 && <Pass onPress={() => open({ name: 'shop', salon, tab: 'plans' })} plans={shop.plans} />}
            {shop && shop.products.length > 0 && <ShopLink label="Products to collect at the salon" onPress={() => open({ name: 'shop', salon, tab: 'products' })} />}
            {shop && shop.courses.length > 0 && <ShopLink label="Courses" onPress={() => open({ name: 'shop', salon, tab: 'courses' })} />}

            <View style={styles.menuHead}>
              <Label accessibilityRole="header" style={styles.h2}>Services</Label>
              {salon.serves === 'all' && asksWho(services) && (
                <View accessibilityRole="radiogroup" style={styles.who}>
                  {whoOptions.map(([one, label]) => (
                    <Press accessibilityRole="radio" accessibilityState={{ checked: who === one }} key={label} onPress={() => setWho(one)} style={[styles.whoOne, who === one && styles.whoOn]}>
                      <Label style={[styles.whoText, who === one && styles.whoTextOn]}>{label}</Label>
                    </Press>
                  ))}
                </View>
              )}
            </View>
          </View>
          {tabs}
          <View>
            {kinds.map((kind) => (
              <View key={kind} onLayout={(event: LayoutChangeEvent) => { heights.current.kinds[kind] = event.nativeEvent.layout.height }} style={styles.kind}>
                <View style={styles.kindHead}>
                  <Label accessibilityRole="header" style={styles.h3}>{categoryNames[kind]}</Label>
                  <View style={styles.rule} />
                </View>
                {shown.filter(({ category }) => category === kind).map((service) => {
                  const at = picks.findIndex((pick) => pick.service.id === service.id)
                  return (
                    <ServiceCard
                      canBook={salon.isAcceptingBookings && doers(service).length > 0}
                      isFull={picks.length >= MAX_ITEMS}
                      isPicked={at >= 0}
                      key={service.id}
                      onPress={() => (at < 0 ? setChoosing(service) : setPicks(picks.filter((_, index) => index !== at)))}
                      salon={salon}
                      service={service}
                      services={services}
                    />
                  )
                })}
              </View>
            ))}
          </View>
          {!shown.length && <Words>{services.length ? 'This salon has no services for this choice.' : 'This salon has not added its services yet.'}</Words>}
          {staff.length > 0 && <People staff={staff} />}
          {reviews && reviews.length > 0 && <Reviews reviews={reviews} salon={salon} today={today} />}
        </View>
      </ScrollView>

      <View pointerEvents="box-none" style={[styles.top, isPastPhoto && styles.topOn]}>
        <View pointerEvents="box-none" style={[styles.bar, { height: barHeight, paddingTop: top }]}>
          <Press accessibilityLabel="Back" hitSlop={6} onPress={back} style={styles.round}>
            <View style={styles.backIcon}><Icon size={20} source={icons.chevron} tint={color.navy} /></View>
          </Press>
          <View pointerEvents="none" style={box.fill}>
            {isPastPhoto && (
              <>
                <Label adjustsFontSizeToFit={false} style={styles.barTitle}>{salon.name}</Label>
                <View style={styles.barPlace}>
                  <Icon size={12} source={icons.pin} tint={color.gold} />
                  <Label adjustsFontSizeToFit={false} style={text.small}>{[salon.area, salon.city].filter(Boolean).join(', ')}</Label>
                </View>
              </>
            )}
          </View>
          <Heart salon={salon} />
        </View>
        {isPastPhoto && isInMenu && tabs}
      </View>

      {picks.length > 0 && <Chosen onPress={() => open({ name: 'book', picks, salon })} onRemove={(at) => setPicks(picks.filter((_, index) => index !== at))} picks={picks} />}
      {choosing && (
        <ChooseSheet
          doers={doers(choosing)}
          onAdd={(pick) => {
            setPicks([...picks, pick])
            setChoosing(undefined)
          }}
          onClose={() => setChoosing(undefined)}
          service={choosing}
        />
      )}
    </View>
  )
}

/** The photos from edge to edge, one at a time. */
function Gallery({ photos }: { photos: string[] }) {
  const [wide, setWide] = useState(0)
  const [at, setAt] = useState(0)
  return (
    <View onLayout={(event) => setWide(event.nativeEvent.layout.width)} style={styles.gallery}>
      {photos.length > 1 ? (
        <ScrollView accessibilityLabel={`${photos.length} photos of the salon`} horizontal onScroll={(event) => wide && setAt(Math.round(event.nativeEvent.contentOffset.x / wide))} pagingEnabled scrollEventThrottle={32} showsHorizontalScrollIndicator={false}>
          {photos.map((photo) => <Photo icon={icons.store} key={photo} style={[styles.photo, { width: wide }]} uri={photo} />)}
        </ScrollView>
      ) : (
        <Photo icon={icons.store} style={[styles.photo, styles.wide]} uri={photos[0] ?? ''} />
      )}
      {photos.length > 1 && (
        <View pointerEvents="none" style={styles.dots}>
          {photos.map((photo, i) => <View key={photo} style={[styles.dot, i === at && styles.dotOn]} />)}
        </View>
      )}
    </View>
  )
}

/** Its name, and what somebody asks before going there. */
function About({ salon, today }: { salon: SalonDto; today: string }) {
  const wide = useWide()
  const [isLong, setLong] = useState(false)
  const { latitude, longitude } = salon.location
  const hours = hoursOn(salon.hours, today)
  return (
    <View style={styles.about}>
      <Words style={[styles.h1, wide < 360 && styles.h1Small]}>{salon.name}</Words>
      <View style={styles.nameRow}>
        <Words style={styles.lead}>{`Salon ${servesNames[salon.serves].toLowerCase()} in ${salon.area || salon.city}`}</Words>
        {salon.ratingCount > 0 && (
          <View accessibilityLabel={`${salon.rating} stars from ${salon.ratingCount} reviews`} accessible style={styles.score}>
            <Icon size={14} source={icons.star} tint={color.star} />
            <Label style={styles.scoreText}>{salon.rating.toFixed(1)}</Label>
            <Label style={text.small}>({salon.ratingCount})</Label>
          </View>
        )}
      </View>
      {!salon.isAcceptingBookings && <Words style={styles.closed}>This salon is not taking bookings right now.</Words>}
      <View style={styles.facts}>
        <Fact icon={icons.clock}>{hours === 'Closed' ? 'Usually closed today' : `Usually open today, ${hours}`}</Fact>
        <Press accessibilityHint="Opens the map" onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`)}>
          <Fact action="Map" icon={icons.pin}>{[salon.addressLine, salon.area, salon.city].filter(Boolean).join(', ')}</Fact>
        </Press>
        {salon.offersHome && <Fact icon={icons.house}>{`Comes to your home within ${salon.homeRadiusKm} km, ${salon.travelPaise ? `${rupees(salon.travelPaise)} for travel` : 'no travel charge'}`}</Fact>}
        {salon.isClinic && <Fact icon={icons.check}>Clinic with a checked licence</Fact>}
      </View>
      {salon.description ? (
        <View>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={isLong ? undefined : 3} style={styles.story}>{salon.description}</Text>
          {salon.description.length > 150 && <Press hitSlop={10} onPress={() => setLong(!isLong)}><Label style={styles.link}>{isLong ? 'Show less' : 'Read more'}</Label></Press>}
        </View>
      ) : null}
    </View>
  )
}

const Fact = ({ icon, action, children }: { icon: number; action?: string; children: string }) => (
  <View style={styles.fact}>
    <Icon size={17} source={icon} tint={color.gold} />
    <Words style={styles.factText}>{children}</Words>
    {action && <Label style={styles.link}>{action}</Label>}
  </View>
)

const ShopLink = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Press onPress={onPress} style={styles.shopLink}>
    <Label style={styles.shopText}>{label}</Label>
    <View style={styles.forward}><Icon size={16} source={icons.chevron} tint={color.sub} /></View>
  </Press>
)

/** The kinds of service, under the title and again in the bar once the menu is on the screen. */
function KindTabs({ kinds, current, onPress }: { kinds: ServiceCategory[]; current: ServiceCategory | undefined; onPress: (kind: ServiceCategory) => void }) {
  const row = useRef<ComponentRef<typeof ScrollView>>(null)
  const starts = useRef<Partial<Record<ServiceCategory, number>>>({})
  const show = (kind: ServiceCategory | undefined, animated: boolean) => row.current?.scrollTo({ animated, x: Math.max(0, ((kind && starts.current[kind]) ?? 0) - 70) })
  // The chosen one stays on the screen while the page moves.
  useEffect(() => show(current, true), [current])
  return (
    <ScrollView accessibilityRole="tablist" contentContainerStyle={styles.tabs} horizontal ref={row} showsHorizontalScrollIndicator={false} style={styles.tabRow}>
      {kinds.map((kind) => {
        const on = kind === current
        return (
          <Press
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            key={kind}
            onLayout={(event: LayoutChangeEvent) => {
              starts.current[kind] = event.nativeEvent.layout.x
              if (on) show(kind, false)
            }}
            onPress={() => onPress(kind)}
            style={[styles.tab, on && styles.tabOn]}
          >
            <Icon size={18} source={categoryIcons[kind]} tint={on ? color.goldOn : color.gold} />
            <Label style={[styles.tabText, on && styles.tabTextOn]}>{categoryNames[kind]}</Label>
          </Press>
        )
      })}
    </ScrollView>
  )
}

/** What is chosen so far, a look at it, and the way on. */
function Chosen({ picks, onPress, onRemove }: { picks: Choice[]; onPress: () => void; onRemove: (at: number) => void }) {
  const [isOpen, setOpen] = useState(false)
  const total = `${picks.some(isFromPrice) ? 'From ' : ''}${rupees(totalOf(picks))}`
  return (
    <View style={styles.chosen}>
      <View style={styles.sum}>
        <Label style={text.small}>{picks.length} {picks.length === 1 ? 'service' : 'services'} added</Label>
        <Label style={styles.total}>{total}</Label>
      </View>
      <View style={styles.steps}>
        <Press onPress={() => setOpen(true)} style={[styles.go, styles.step, styles.cart]}><Label style={styles.cartText}>View cart</Label></Press>
        <Press onPress={onPress} style={[styles.go, styles.step]}><Label style={styles.goText}>Proceed to book</Label></Press>
      </View>
      {isOpen && (
        <Sheet
          footer={
            <Press onPress={() => { setOpen(false); onPress() }} style={[styles.go, styles.goWide]}><Label style={styles.goText}>Proceed to book</Label></Press>
          }
          onClose={() => setOpen(false)}
          title="Your cart"
        >
          {picks.map((pick, at) => (
            <View key={pick.service.id} style={styles.item}>
              <View style={box.fill}>
                <Words style={text.strong}>{pick.service.name}</Words>
                <Words style={text.small}>{[(pick.service.options.length > 1 || pick.addonIds.length > 0) && nameOf(pick), duration(minutesOf(pick)), pick.staff && `with ${pick.staff.name}`].filter(Boolean).join(', ')}</Words>
              </View>
              <Label style={text.strong}>{isFromPrice(pick) ? 'From ' : ''}{rupees(priceOf(pick))}</Label>
              <Press accessibilityLabel={`Remove ${pick.service.name}`} hitSlop={10} onPress={() => onRemove(at)}><Icon size={18} source={icons.trash} tint={color.sub} /></Press>
            </View>
          ))}
          <View style={box.between}>
            <Label style={text.strong}>Total</Label>
            <Label style={styles.total}>{total}</Label>
          </View>
        </Sheet>
      )}
    </View>
  )
}

/** The price, extras and person for one service. */
function ChooseSheet({ service, doers, onAdd, onClose }: { service: ServiceDto; doers: StaffDto[]; onAdd: (pick: Choice) => void; onClose: () => void }) {
  const [optionId, setOption] = useState(service.options[0]!.id)
  const [addonIds, setAddons] = useState<string[]>([])
  const [staff, setStaff] = useState<StaffDto | null>(null)
  const pick: Choice = { addonIds, optionId, service, staff }
  const extra = (level: StaffDto['level']) => (level === 'junior' ? 0 : service.levelExtraPaise[level])
  return (
    <Sheet
      footer={<Button label={`Add for ${isFromPrice(pick) ? 'at least ' : ''}${rupees(priceOf(pick))}`} onPress={() => onAdd(pick)} />}
      onClose={onClose}
      title={service.name}
    >
      <View accessibilityRole="radiogroup">
        <Words style={text.strong}>Choose one</Words>
        {service.options.map((option) => (
          <Option key={option.id} label={option.label} on={option.id === optionId} onPress={() => setOption(option.id)} price={rupees(option.pricePaise)} role="radio" />
        ))}
      </View>
      {service.addons.length > 0 && (
        <View>
          <Words style={text.strong}>Extras</Words>
          {service.addons.map(({ id, label, pricePaise }) => (
            <Option
              key={id}
              label={label}
              on={addonIds.includes(id)}
              onPress={() => setAddons(addonIds.includes(id) ? addonIds.filter((one) => one !== id) : [...addonIds, id])}
              price={`+ ${rupees(pricePaise)}`}
              role="checkbox"
            />
          ))}
        </View>
      )}
      <View accessibilityRole="radiogroup">
        <Words style={text.strong}>Who should do it?</Words>
        <Option label="Anyone who is free" on={!staff} onPress={() => setStaff(null)} role="radio" />
        {doers.map((one) => (
          <Option
            key={one.id}
            label={[one.name, levelNames[one.level], genderNames[one.gender]].filter(Boolean).join(', ')}
            on={staff?.id === one.id}
            onPress={() => setStaff(one)}
            role="radio"
            {...(extra(one.level) ? { price: `+ ${rupees(extra(one.level))}` } : {})}
          />
        ))}
      </View>
      <Words style={text.small}>{nameOf(pick)}, about {duration(minutesOf(pick))}</Words>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: color.cream, flex: 1 },
  gallery: { backgroundColor: color.field, height: HERO },
  photo: { alignItems: 'center', height: HERO, justifyContent: 'center' },
  wide: { width: '100%' },
  dots: { alignSelf: 'center', bottom: 38, flexDirection: 'row', gap: 5, position: 'absolute' },
  dot: { backgroundColor: '#FFFFFF8C', borderRadius: 3, height: 6, width: 6 },
  dotOn: { backgroundColor: color.white, width: 18 },
  sheet: { backgroundColor: color.cream, borderTopLeftRadius: ROUND, borderTopRightRadius: ROUND, marginTop: -ROUND, paddingBottom: 40, paddingHorizontal: 20, paddingTop: PAD },

  about: { gap: 6, paddingBottom: 22 },
  nameRow: { alignItems: 'center', columnGap: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  h1: { ...serif, color: color.text, fontSize: 25, lineHeight: 32 },
  h1Small: { fontSize: 22, lineHeight: 28 },
  score: { alignItems: 'center', flexDirection: 'row', gap: 4, height: 30 },
  scoreText: { color: color.text, fontSize: 15, fontWeight: '700' },
  lead: { color: color.sub, flexShrink: 1, fontSize: 14.5, lineHeight: 20 },
  closed: { color: color.error, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  facts: { gap: 12, paddingVertical: 14 },
  fact: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  factText: { color: color.text, flex: 1, fontSize: 14, lineHeight: 20 },
  link: { color: color.brand, fontSize: 14, fontWeight: '700' },
  story: { color: color.sub, fontSize: 14, lineHeight: 21 },
  shopLink: { alignItems: 'center', borderBottomColor: color.edge, borderBottomWidth: 1, flexDirection: 'row', height: 54, justifyContent: 'space-between' },
  shopText: { color: color.text, fontSize: 14.5, fontWeight: '600' },
  forward: { transform: [{ rotate: '-90deg' }] },

  menuHead: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', minHeight: 66, paddingTop: 30 },
  h2: { ...serif, color: color.text, fontSize: 22 },
  h3: { ...serif, color: color.text, fontSize: 19 },
  kindHead: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  rule: { backgroundColor: color.edge, flex: 1, height: 1 },
  who: { backgroundColor: color.field, borderRadius: 10, flexDirection: 'row', padding: 3 },
  whoOne: { borderRadius: 8, height: 30, justifyContent: 'center', paddingHorizontal: 12 },
  whoOn: { backgroundColor: color.white },
  whoText: { color: color.sub, fontSize: 13, fontWeight: '600' },
  whoTextOn: { color: color.text },
  kind: { gap: 14, paddingTop: 24 },

  tabRow: { backgroundColor: color.cream, borderBottomColor: color.edge, borderBottomWidth: 1, flexGrow: 0, height: TABS, marginHorizontal: -20 },
  tabs: { alignItems: 'center', gap: 10, paddingHorizontal: 20 },
  tab: { alignItems: 'center', backgroundColor: color.white, borderColor: color.edge, borderRadius: 21, borderWidth: 1.5, flexDirection: 'row', gap: 7, height: 42, paddingHorizontal: 15 },
  tabOn: { backgroundColor: color.deep, borderColor: color.deep },
  tabText: { color: color.goldInk, fontSize: 14.5, fontWeight: '600' },
  tabTextOn: { color: color.goldOn },

  top: { left: 0, paddingHorizontal: 20, position: 'absolute', right: 0, top: 0 },
  topOn: { backgroundColor: color.cream, borderBottomColor: color.edge, borderBottomWidth: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', gap: 12, marginHorizontal: -6 },
  barTitle: { ...serif, color: color.text, fontSize: 17 },
  barPlace: { alignItems: 'center', flexDirection: 'row', gap: 4 },
  round: { alignItems: 'center', backgroundColor: color.white, borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  backIcon: { transform: [{ rotate: '90deg' }] },

  // On a small phone the buttons go under the sum.
  chosen: { alignItems: 'center', backgroundColor: color.cream, borderTopColor: color.edge, borderTopWidth: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  sum: { maxWidth: '100%' },
  steps: { flexDirection: 'row', flexGrow: 1, gap: 10, justifyContent: 'flex-end', maxWidth: 420 },
  step: { flexGrow: 1 },
  total: { color: color.text, fontSize: 17, fontWeight: '700' },
  go: { alignItems: 'center', backgroundColor: color.deep, borderColor: color.gold, borderRadius: 12, borderWidth: 1.5, height: 46, justifyContent: 'center', paddingHorizontal: 14 },
  goWide: { height: 52 },
  goText: { color: color.goldOn, fontSize: 14.5, fontWeight: '700' },
  cart: { backgroundColor: color.white },
  cartText: { color: color.goldInk, fontSize: 14.5, fontWeight: '700' },
  item: { alignItems: 'center', borderBottomColor: color.edge, borderBottomWidth: 1, flexDirection: 'row', gap: 12, paddingBottom: 14 },
})
