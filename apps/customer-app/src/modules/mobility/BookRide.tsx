import { useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { nearbyVehicleSchema } from '@shared/contracts/mobility'
import type { NearbyVehicle, Place, VehicleKind } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Button, Icon, Label, color, themed } from '../../ui'
import { OffersSheet, PaySheet, Tab, TabLine, Tabs, payIcons, payLabel } from './Checkout'
import { PlaceList, PlacePicker, cityCentre } from './Places'
import type { PlaceField } from './Places'
import { PriceSheet } from './Price'
import { RideMap } from './RideMap'
import type { Pin } from './mapParts'
import { Explore, VehicleList, VehicleSkeleton } from './Vehicles'
import { WhenSheet } from './When'
import { MAX_STOPS, MINUTES_AHEAD, useBook, useOneRideOnly, usePayWay, usePickup, useQuote, useVehicles } from './booking'
import type { Trip } from './booking'
import { decodePolyline } from './map'
import type { Point } from './map'
import { distance, duration, mapName, showDate, showTime, soonest } from './model'
import { Floating, Skeleton, Words, box, icons, text, useBack } from './parts'
import { useTaxi } from './store'
import type { RideStart } from './store'
import { useLoad } from './useLoad'

const nearSchema = z.array(nearbyVehicleSchema)
/** What drivers drive, as one of our three pictures. */
export const kindOf = (vehicle: string): VehicleKind => (vehicle === 'auto' || vehicle === 'car' ? vehicle : 'bike')

/** Free vehicles around a place. They move between two answers. */
export function useNearby(at: Point | undefined, vehicleTypeId: string | undefined, isOn: boolean): NearbyVehicle[] {
  const spot = isOn && at ? `latitude=${at.latitude}&longitude=${at.longitude}${vehicleTypeId ? `&vehicleTypeId=${vehicleTypeId}` : ''}` : ''
  const load = useCallback(() => (spot ? api(`/mobility/nearby?${spot}`, nearSchema) : Promise.resolve([])), [spot])
  return useLoad(load, spot ? 5_000 : 0).data ?? []
}

/** A city ride: the map fills the page, and the sheet at the bottom asks where to, then with what. */
export function BookRide({ start, isInFront }: { start: RideStart; isInFront: boolean }) {
  const { back } = useTaxi()
  const { top, bottom } = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const { pickup, setPickup, isLocating, error: placeError, find } = usePickup()
  const [drop, setDrop] = useState(start.drop)
  const [stops, setStops] = useState<Place[]>(start.drop ? (start.stops ?? []) : [])
  const [startAt, setStartAt] = useState<Date>()
  const [vehicleId, setVehicleId] = useState(start.vehicleTypeId)
  const [promoCode, setPromoCode] = useState('')
  const [planId, setPlanId] = useState<string>()
  // A bike was asked for, so the page starts with the search and the bike is chosen when the prices are there.
  const [picking, setPicking] = useState<PlaceField | undefined>(start.kind && !start.drop ? 'drop' : undefined)
  const [sheet, setSheet] = useState<'when' | 'pay' | 'offers' | 'price'>()
  const [sheetHeight, setSheetHeight] = useState(320)
  const [looks, setLooks] = useState(0) // counts up to show the whole trip again
  useOneRideOnly()

  const { vehicles: all, isLoading: isLoadingAll, error: allError, reload: reloadAll } = useVehicles(pickup ?? (isLocating ? undefined : cityCentre))
  const trip = useMemo<Trip | undefined>(
    () =>
      pickup && drop
        ? { drop, outstation: null, pickup, scheduledFor: startAt?.toISOString() ?? null, service: 'ride', stops }
        : undefined,
    [pickup, drop, stops, startAt]
  )
  const { quote, error, isAway, isFresh, refresh } = useQuote(trip, promoCode)
  const { book, busy, error: refused } = useBook(refresh)

  const offered = quote?.vehicles ?? []
  const vehicle =
    offered.find(({ vehicleTypeId }) => vehicleTypeId === vehicleId) ??
    offered.find(({ kind }) => kind === start.kind) ??
    offered[0]
  const chosenId = vehicle?.vehicleTypeId ?? vehicleId
  const { config } = useTaxi()
  const planPaise = config?.insurancePlans.find(({ id }) => id === planId)?.pricePaise ?? 0
  const farePaise = vehicle ? vehicle.fare.totalPaise - vehicle.discountPaise : 0
  const totalPaise = farePaise + planPaise
  const pay = usePayWay(vehicle?.paymentMethods, totalPaise)
  const nearby = useNearby(pickup, chosenId, isInFront && !picking)

  const change = (what: () => void) => {
    // A code is for one trip and one vehicle, and may not fit the next.
    setPromoCode('')
    what()
  }
  const onPick = (place: Place) => {
    change(() => {
      if (picking === 'pickup') setPickup(place)
      if (picking === 'drop') setDrop(place)
      if (picking === 'stop') setStops((now) => [...now, place].slice(0, MAX_STOPS))
    })
    setPicking(undefined)
    setLooks((now) => now + 1)
  }
  const goBack = () => {
    if (!drop) return back()
    change(() => {
      setDrop(undefined)
      setStops([])
    })
    setLooks((now) => now + 1)
  }
  useBack(goBack)
  const go = (offeredFarePaise: number | null) => {
    if (!trip || !vehicle || !pay.way) return
    void book(trip, pay.way, {
      expectedTotalPaise: offeredFarePaise === null ? totalPaise : offeredFarePaise + planPaise,
      insurancePlanId: planId ?? null,
      offeredFarePaise,
      promoCode,
      vehicleTypeId: vehicle.vehicleTypeId,
    }).then((isBooked) => !isBooked && setSheet(undefined))
  }

  const road = useMemo(() => decodePolyline(quote?.polyline ?? ''), [quote?.polyline])
  const isGuess = road.length < 2
  const line = quote && pickup && drop ? (isGuess ? [pickup, ...stops, drop] : road) : []
  const places = [pickup, ...stops, drop].filter((place) => place !== undefined)
  const pins: Pin[] = [
    ...(pickup
      ? [{ ...pickup, id: 'pickup', isPoint: !drop, kind: 'pickup' as const, label: drop ? mapName(pickup.address) : 'Pickup point', onPress: () => setPicking('pickup') }]
      : []),
    ...stops.map((stop, i) => ({
      ...stop,
      id: `stop${i}`,
      kind: 'stop' as const,
      label: `Stop ${i + 1}: ${mapName(stop.address)}`,
      onPress: () => change(() => setStops((now) => now.filter((_, n) => n !== i))),
    })),
    ...(drop ? [{ ...drop, id: 'drop', kind: 'drop' as const, label: mapName(drop.address), onPress: () => setPicking('drop') }] : []),
  ]

  const pickupName = isLocating && !pickup ? 'Finding your location…' : (pickup?.address ?? 'Choose the pickup')
  const reason = !pickup && !isLocating ? 'Set your pickup to book.' : trip && isFresh && !error && !vehicle ? 'No vehicle is available for this trip.' : ''
  const dropAt = (etaMinutes: number) => showTime(new Date((startAt?.getTime() ?? Date.now() + etaMinutes * 60_000) + (quote?.durationMinutes ?? 0) * 60_000))

  return (
    <View style={box.fill}>
      <RideMap
        bottom={sheetHeight}
        fit={places.length ? places : [cityCentre]}
        isGuess={isGuess}
        pins={pins}
        road={line}
        showsMe
        top={top + 60}
        vehicles={nearby.map((one) => {
          const type = all?.find(({ vehicleTypeId }) => vehicleTypeId === chosenId)
          return { ...one, imageUrl: type?.imageUrl ?? '', kind: type?.kind ?? kindOf(one.vehicle) }
        })}
        view={String(looks)}
      />

      <Floating icon={icons.chevron} label="Back" onPress={goBack} style={{ ...styles.back, top: top + 12 }} />
      {isLocating && !pickup && (
        <View style={[styles.badge, box.row, { top: top + 14 }]}>
          <ActivityIndicator color={color.brand} size="small" />
          <Label style={styles.badgeText}>Finding your location</Label>
        </View>
      )}
      {drop && quote && (
        <View pointerEvents="none" style={[styles.badge, { top: top + 12 }]}>
          <Label style={styles.badgeStrong}>{distance(quote.distanceMeters)}</Label>
          <Label style={text.small}>≈ {duration(quote.durationMinutes)}</Label>
        </View>
      )}
      <View pointerEvents="box-none" style={[styles.above, { bottom: sheetHeight + 12 }]}>
        {drop ? (
          <>
            <View style={box.fill} />
            {stops.length < MAX_STOPS && (
              <Pressable accessibilityRole="button" onPress={() => setPicking('stop')} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
                <Icon size={17} source={icons.plus} tint={color.text} />
                <Label style={styles.pillText}>Add stop</Label>
              </Pressable>
            )}
          </>
        ) : (
          <Pressable
            accessibilityLabel={`Pickup ${pickupName}. Tap to change`}
            accessibilityRole="button"
            onPress={() => setPicking('pickup')}
            style={({ pressed }) => [styles.pill, styles.pickup, pressed && styles.pressed]}
          >
            <View style={styles.dot} />
            {isLocating && !pickup ? <Skeleton height={14} width="70%" /> : <Label adjustsFontSizeToFit={false} style={styles.pillText}>{pickupName}</Label>}
          </Pressable>
        )}
        <Floating
          icon={icons.locate}
          label={drop ? 'Show the whole trip' : 'Go to my location'}
          onPress={() => {
            setLooks((now) => now + 1)
            if (!drop || !pickup) void find()
          }}
          tint={color.brand}
        />
      </View>

      <View
        onLayout={({ nativeEvent: { layout } }) => setSheetHeight(Math.round(layout.height))}
        style={[styles.sheet, { maxHeight: Math.round(height * (drop ? 0.7 : 0.52)), paddingBottom: bottom + 12 }]}
      >
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {!drop ? (
            <>
              <Pressable accessibilityRole="search" onPress={() => setPicking('drop')} style={({ pressed }) => [styles.search, pressed && styles.pressed]}>
                <Icon size={20} source={icons.search} tint={color.brand} />
                <Label style={styles.searchText}>Where do you want to go?</Label>
              </Pressable>
              {placeError !== '' && !pickup && <Problem action="Retry" onPress={() => void find()} words={placeError} />}
              <Recents onPick={(place) => change(() => setDrop(place))} />
              <Explore
                onPick={(id) => {
                  setVehicleId(id)
                  setPicking('drop')
                }}
                vehicles={all}
              />
              {allError && !all && <Problem action="Retry" onPress={() => void reloadAll()} words={allError} />}
            </>
          ) : !pickup && !isLocating ? (
            <Problem action="Choose pickup" onPress={() => setPicking('pickup')} words={placeError || 'Choose where the ride should pick you up.'} />
          ) : error ? (
            <Problem action={isAway ? 'Change pickup' : 'Change drop'} onPress={() => setPicking(isAway ? 'pickup' : 'drop')} words={error} />
          ) : !quote ? (
            <VehicleSkeleton count={Math.min(5, Math.max(3, all?.length ?? 4))} />
          ) : offered.length === 0 && !isLoadingAll ? (
            <Problem action="Refresh" onPress={() => void refresh()} words="No ride is available at this location right now." />
          ) : (
            <View style={!isFresh && styles.old}>
              <VehicleList
                chosenId={chosenId}
                dropAt={dropAt}
                onPick={(id) => id !== chosenId && change(() => setVehicleId(id))}
                others={(all ?? []).filter((one) => !offered.some(({ vehicleTypeId }) => vehicleTypeId === one.vehicleTypeId))}
                vehicles={offered.map((one) => ({ ...one, beforePaise: one.fare.totalPaise, totalPaise: one.fare.totalPaise - one.discountPaise }))}
              />
            </View>
          )}
          {refused !== '' && <Words style={text.error}>{refused}</Words>}
        </ScrollView>

        {drop && (
          <View style={styles.footer}>
            {vehicle && (
              <>
                <Tabs>
                  <Tab icon={icons.clock} label={startAt ? `Pickup ${showDate(startAt)}` : 'Pickup now'} onPress={() => setSheet('when')} />
                </Tabs>
                <Tabs>
                  <Tab icon={payIcons[pay.way ?? 'cash']} label={payLabel(pay.way)} onPress={() => setSheet('pay')} />
                  <TabLine />
                  <Tab
                    icon={icons.coupon}
                    isOn={promoCode !== '' && vehicle.discountPaise > 0}
                    label={promoCode && vehicle.discountPaise > 0 ? `${promoCode} applied` : 'Offers'}
                    onPress={() => setSheet('offers')}
                  />
                </Tabs>
              </>
            )}
            {reason !== '' && <Words style={styles.reason}>{reason}</Words>}
            <Button
              busy={busy || (Boolean(trip) && !isFresh)}
              disabled={!vehicle || !isFresh || !pay.way}
              label={vehicle ? `${startAt ? 'Schedule' : 'Book'} ${vehicle.name}` : 'Book ride'}
              onPress={() => (vehicle?.priceRange && !promoCode ? setSheet('price') : go(null))}
            />
          </View>
        )}
      </View>

      {picking && (
        <PlacePicker
          field={picking}
          key={picking}
          near={(picking === 'pickup' ? pickup : (drop ?? pickup)) ?? cityCentre}
          onClose={() => setPicking(undefined)}
          onPick={onPick}
          {...(picking === 'drop' ? { pickup: { label: pickupName, onPress: () => setPicking('pickup') } } : {})}
        />
      )}
      {sheet === 'when' && (
        <WhenSheet
          days={7}
          earliest={soonest(MINUTES_AHEAD)}
          onClose={() => setSheet(undefined)}
          onNow={() => setStartAt(undefined)}
          onPick={setStartAt}
          title="Pickup time"
          value={startAt}
        />
      )}
      {sheet === 'pay' && vehicle && (
        <PaySheet onClose={() => setSheet(undefined)} onPlan={setPlanId} pay={pay} planId={planId} totalPaise={totalPaise} vehicle={vehicle} />
      )}
      {sheet === 'offers' && (
        <OffersSheet
          applied={promoCode}
          error={error}
          isChecking={!isFresh}
          onApply={setPromoCode}
          onClose={() => {
            // A code that does not work would block the prices behind the sheet.
            if (error || !vehicle?.discountPaise) setPromoCode('')
            setSheet(undefined)
          }}
          savedPaise={vehicle?.discountPaise ?? 0}
        />
      )}
      {sheet === 'price' && vehicle?.priceRange && (
        <PriceSheet
          busy={busy}
          coverPaise={planPaise}
          normalPaise={vehicle.fare.totalPaise}
          onBook={go}
          onClose={() => setSheet(undefined)}
          range={vehicle.priceRange}
          vehicle={vehicle.name}
          verb={startAt ? 'Schedule' : 'Book'}
        />
      )}
    </View>
  )
}

function Recents({ onPick }: { onPick: (place: Place) => void }) {
  const { places, recent } = useTaxi()
  if (!places.length && !recent.length) return <Words style={styles.hint}>Your saved and recent places will show up here.</Words>
  return (
    <View>
      <PlaceList max={5} onPick={onPick} />
    </View>
  )
}

/** What went wrong, with the way out next to it. */
export const Problem = ({ words, action, onPress }: { words: string; action: string; onPress: () => void }) => (
  <View accessibilityLiveRegion="polite" style={[styles.problem, box.row]}>
    <Icon size={19} source={icons.info} tint={color.red} />
    <Words style={styles.problemText}>{words}</Words>
    <Pressable accessibilityRole="button" hitSlop={8} onPress={onPress} style={styles.problemButton}>
      <Label style={styles.problemAction}>{action}</Label>
    </Pressable>
  </View>
)

const shadow = '0px 2px 8px #00001A33'
const styles = themed(() => ({
  pressed: { opacity: 0.7 },
  back: { left: 16, position: 'absolute', transform: [{ rotate: '90deg' }] },
  badge: { alignSelf: 'center', backgroundColor: color.white, borderRadius: 16, boxShadow: shadow, paddingHorizontal: 16, paddingVertical: 8, position: 'absolute' },
  badgeText: { color: color.text, fontSize: 13, fontWeight: '600' },
  badgeStrong: { color: color.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  above: { alignItems: 'center', flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 16 },
  pill: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 22,
    boxShadow: shadow,
    flexDirection: 'row',
    gap: 9,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  pickup: { flex: 1 },
  pillText: { color: color.text, flexShrink: 1, fontSize: 13.5, fontWeight: '600' },
  dot: { backgroundColor: color.success, borderRadius: 6, height: 12, width: 12 },
  sheet: {
    backgroundColor: color.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    bottom: 0,
    boxShadow: '0px -4px 18px #00001A26',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  handle: { alignSelf: 'center', backgroundColor: color.line, borderRadius: 3, height: 5, marginBottom: 6, marginTop: 10, width: 44 },
  body: { gap: 10, paddingBottom: 10, paddingHorizontal: 16, paddingTop: 6 },
  search: {
    alignItems: 'center',
    borderColor: color.brand,
    borderRadius: 28,
    borderWidth: 1.5,
    flexDirection: 'row',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 18,
  },
  searchText: { color: color.text, fontSize: 15.5, fontWeight: '600' },
  hint: { paddingVertical: 6 },
  old: { opacity: 0.5 },
  footer: { borderTopColor: color.line, borderTopWidth: 1, gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  reason: { textAlign: 'center' },
  problem: { backgroundColor: '#FDEBED', borderRadius: 14, padding: 12 },
  problemText: { color: color.text, flex: 1 },
  problemButton: { backgroundColor: color.white, borderRadius: 16, justifyContent: 'center', minHeight: 34, paddingHorizontal: 13 },
  problemAction: { color: color.brand, fontSize: 13, fontWeight: '700' },
}))
