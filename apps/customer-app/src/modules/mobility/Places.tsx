import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import type { Place } from '@shared/contracts/mobility'
import { foundPlaceSchema } from '@shared/contracts/places'
import { api } from '../../api'
import { Button, Icon, Label, color, themed } from '../../ui'
import { RideMap } from './RideMap'
import { locate } from './location'
import type { Point } from './map'
import { shortName } from './model'
import { Chip, Field, Floating, Header, IconButton, Page, Skeleton, Words, box, icons, text, useBack } from './parts'
import { useTaxi } from './store'
import { messageOf, useAction } from './useLoad'

const labels = ['Home', 'Work'] as const
const labelIcon = (label: string) => (/home/i.test(label) ? icons.house : /work|office/i.test(label) ? icons.work : icons.pin)
/** Shown before the phone knows where it is. */
export const cityCentre: Point = { latitude: 22.7196, longitude: 75.8577 }

const query = ({ latitude, longitude }: Point) => `latitude=${latitude}&longitude=${longitude}`
const listSchema = z.array(foundPlaceSchema)
/** The address of a point, or an empty text when nobody knows it. */
export const addressAt = async (point: Point) => {
  const found = await api(`/places/at?${query(point)}`, foundPlaceSchema).catch(() => undefined)
  return found?.address ?? ''
}

function useSearch(words: string, near: Point) {
  const [answer, setAnswer] = useState<{ words: string; places: z.infer<typeof listSchema>; error?: string }>()
  const isLongEnough = words.length >= 3
  useEffect(() => {
    if (!isLongEnough) return
    let isCurrent = true
    // Waits until the typing pauses, because every search costs money.
    const timer = setTimeout(() => {
      api(`/places?q=${encodeURIComponent(words)}&${query(near)}`, listSchema)
        .then((places) => isCurrent && setAnswer({ places, words }))
        .catch((e: unknown) => isCurrent && setAnswer({ error: messageOf(e), places: [], words }))
    }, 500)
    return () => {
      isCurrent = false
      clearTimeout(timer)
    }
  }, [words, near, isLongEnough])
  return isLongEnough && answer?.words === words ? answer : undefined
}

/** Saved and recent places, one below the other with a dashed line between them. */
export function PlaceList({ onPick, max = 6, onRemove }: { onPick: (place: Place) => void; max?: number; onRemove?: (label: string) => void }) {
  const { ownPlaces, places, recent } = useTaxi()
  const saved = new Set(places.map(({ address }) => address))
  const all = [
    ...places.map((place) => ({ ...place, icon: labelIcon(place.label), isOwn: ownPlaces.includes(place) })),
    ...recent.filter(({ address }) => !saved.has(address)).map((place) => ({ ...place, icon: icons.clock, isOwn: false, label: shortName(place.address) })),
  ].slice(0, max)
  return all.map(({ label, icon, isOwn, ...place }, i) => (
    <PlaceRow key={`${label}${place.address}`} body={place.address} icon={icon} isFirst={i === 0} onPress={() => onPick(place)} title={label}>
      {onRemove && isOwn && <IconButton icon={icons.trash} label={`Remove ${label}`} onPress={() => onRemove(label)} tint={color.textMuted} />}
    </PlaceRow>
  ))
}

function PlaceRow({ icon, title, body, isFirst, onPress, children }: { icon: number; title: string; body: string; isFirst: boolean; onPress: () => void; children?: ReactNode }) {
  return (
    <Pressable
      accessibilityLabel={`${title}, ${body}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.place, !isFirst && styles.dashed, pressed && styles.pressed]}
    >
      <Icon size={20} source={icon} tint={color.textMuted} />
      <View style={box.fill}>
        <Label adjustsFontSizeToFit={false} style={styles.placeName}>{title}</Label>
        <Label adjustsFontSizeToFit={false} style={text.small}>{body}</Label>
      </View>
      {children}
    </Pressable>
  )
}

export type PlaceField = 'pickup' | 'stop' | 'drop'
const titles: Record<PlaceField, string> = { drop: 'Drop location', pickup: 'Pickup location', stop: 'Add a stop' }
const confirms: Record<PlaceField, string> = { drop: 'Confirm drop', pickup: 'Confirm pickup', stop: 'Confirm stop' }

/** Finds a place: on the map, by name, or from the saved ones. The drop starts with the names, the others with the map. */
export function PlacePicker({
  field,
  near,
  title = titles[field],
  start = field === 'drop' ? 'names' : 'map',
  pickup,
  onPick,
  onClose,
}: {
  field: PlaceField
  near: Point
  title?: string
  start?: 'names' | 'map'
  /** Shown above the drop, to check or change it. */
  pickup?: { label: string; onPress: () => void }
  onPick: (place: Place) => void
  onClose: () => void
}) {
  const { remember, savePlace } = useTaxi()
  const [shows, setShows] = useState(start)
  const [at, setAt] = useState(near)
  const [saving, setSaving] = useState<string>()

  const back = useCallback(() => {
    if (shows === start) onClose()
    else setShows(start)
  }, [shows, start, onClose])
  useBack(back)

  const pick = ({ latitude, longitude, address }: Place) => {
    const place = { address, latitude, longitude }
    if (saving) savePlace({ ...place, label: saving })
    if (field !== 'pickup') remember(place)
    onPick(place)
  }
  return (
    <Page>
      {shows === 'map' ? (
        <OnMap at={at} confirm={confirms[field]} onBack={back} onPick={pick} onSearch={() => setShows('names')} title={title} />
      ) : (
        <ByName
          near={near}
          onBack={back}
          onMap={(point) => {
            setAt(point ?? near)
            setShows('map')
          }}
          onPick={pick}
          onSaving={setSaving}
          pickup={pickup}
          saving={saving}
          title={title}
        />
      )}
    </Page>
  )
}

function ByName({
  title,
  near,
  pickup,
  saving,
  onSaving,
  onMap,
  onPick,
  onBack,
}: {
  title: string
  near: Point
  pickup: { label: string; onPress: () => void } | undefined
  saving: string | undefined
  onSaving: (label: string | undefined) => void
  onMap: (at?: Point) => void
  onPick: (place: Place) => void
  onBack: () => void
}) {
  const { bottom } = useSafeAreaInsets()
  const { ownPlaces, removePlace } = useTaxi()
  const [words, setWords] = useState('')
  const { busy, error, run } = useAction()
  const typed = words.trim()
  const found = useSearch(typed, near)
  // Android keeps the keyboard open over the next page, although the field is gone.
  useEffect(() => () => Keyboard.dismiss(), [])
  const isTyping = typed.length >= 3

  const here = () =>
    run(async () => {
      const point = await locate()
      const address = await addressAt(point)
      if (address) onPick({ ...point, address })
      else onMap(point) // The customer writes the address there.
    })

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <Header onBack={onBack} title={saving ? `Where is ${saving.toLowerCase()}?` : title} />
      <View style={styles.route}>
        {pickup && (
          <>
            <Pressable accessibilityLabel={`Pickup ${pickup.label}. Tap to change`} accessibilityRole="button" onPress={pickup.onPress} style={styles.routeRow}>
              <View style={[styles.dot, { backgroundColor: color.success }]} />
              <Label adjustsFontSizeToFit={false} style={styles.routeText}>{pickup.label}</Label>
            </Pressable>
            <View style={styles.line} />
          </>
        )}
        <View style={styles.routeRow}>
          <View style={[styles.dot, { backgroundColor: color.red }]} />
          <TextInput
            accessibilityLabel="Search for a place"
            autoCorrect={false}
            autoFocus
            cursorColor={color.brand}
            maxFontSizeMultiplier={1.2}
            maxLength={100}
            onChangeText={setWords}
            placeholder="Street, area or landmark"
            placeholderTextColor="#8A99A3"
            returnKeyType="search"
            style={styles.input}
            value={words}
          />
          {words !== '' && <IconButton icon={icons.close} label="Clear" onPress={() => setWords('')} style={styles.clear} tint={color.textMuted} />}
        </View>
      </View>
      <View style={styles.pills}>
        <Pill icon={icons.map} label="Select on map" onPress={() => onMap()} />
        <Pill icon={icons.locate} label={busy ? 'Finding you…' : 'Current location'} onPress={() => !busy && void here()} />
      </View>
      <ScrollView contentContainerStyle={[styles.list, { paddingBottom: bottom + 16 }]} keyboardShouldPersistTaps="handled">
        {(error || found?.error) && <Words style={text.error}>{error || found?.error}</Words>}
        {isTyping && !found && [0, 1, 2].map((i) => <Skeleton height={44} key={i} style={styles.wait} width="100%" />)}
        {found && !found.error && found.places.length === 0 && <Words>Nothing found. Try another name or select it on the map.</Words>}
        {found?.places.map((place, i) => (
          <PlaceRow
            body={place.address}
            icon={icons.pin}
            isFirst={i === 0}
            key={`${place.latitude},${place.longitude}`}
            onPress={() => onPick({ ...place, address: fullAddress(place) })}
            title={place.name}
          />
        ))}
        {!isTyping && (
          <>
            <PlaceList max={12} onPick={onPick} onRemove={removePlace} />
            <View style={[box.row, styles.labels]}>
              {labels
                .filter((label) => !ownPlaces.some((place) => place.label === label))
                .map((label) => (
                  <Chip key={label} label={`Add ${label.toLowerCase()}`} on={saving === label} onPress={() => onSaving(saving === label ? undefined : label)} />
                ))}
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const Pill = ({ icon, label, onPress }: { icon: number; label: string; onPress: () => void }) => (
  <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.pill, pressed && styles.pressed]}>
    <Icon size={17} source={icon} tint={color.text} />
    <Label style={styles.pillText}>{label}</Label>
  </Pressable>
)

/** The name of a shop is not always part of its address. */
const fullAddress = ({ name, address }: { name: string; address: string }) =>
  (address.startsWith(name) ? address : `${name}, ${address}`).slice(0, 300)

/** The pin stays in the middle and the map moves under it. */
function OnMap({
  title,
  confirm,
  at,
  onPick,
  onSearch,
  onBack,
}: {
  title: string
  confirm: string
  at: Point
  onPick: (place: Place) => void
  onSearch: () => void
  onBack: () => void
}) {
  const { top, bottom } = useSafeAreaInsets()
  const [point, setPoint] = useState(at)
  const [start, setStart] = useState(at)
  const [found, setFound] = useState<{ point: Point; address: string }>()
  const [own, setOwn] = useState('')
  const { busy, error, run } = useAction()

  useEffect(() => {
    let isCurrent = true
    void addressAt(point).then((address) => isCurrent && setFound({ address, point }))
    return () => {
      isCurrent = false
    }
  }, [point])

  const here = () =>
    run(async () => {
      const place = await locate()
      setStart(place)
      setPoint(place)
    })
  const isKnown = found?.point === point
  const address = isKnown ? found.address || own.trim() : ''
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <View style={box.fill}>
        <RideMap
          bottom={0}
          fit={[start]}
          onCenter={(center) => {
            setPoint(center)
            setOwn('')
          }}
          showsMe
          top={0}
          view={`${start.latitude},${start.longitude}`}
        />
        <View pointerEvents="none" style={styles.middle}>
          <View style={styles.needleHead} />
          <View style={styles.needle} />
        </View>
        <View style={[styles.bar, { top: top + 12 }]}>
          <Floating icon={icons.chevron} label="Back" onPress={onBack} style={styles.back} />
          <Pressable accessibilityRole="search" onPress={onSearch} style={styles.find}>
            <Icon size={18} source={icons.search} tint={color.textMuted} />
            <Label style={styles.findText}>Search for a place</Label>
          </Pressable>
        </View>
        <Floating icon={icons.locate} label="Go to my location" onPress={() => !busy && void here()} style={styles.locate} tint={color.brand} />
      </View>
      <View style={[styles.card, { paddingBottom: bottom + 14 }]}>
        <Label style={text.title}>{title}</Label>
        {error !== '' && <Words style={text.error}>{error}</Words>}
        {!isKnown ? (
          <View style={box.row}>
            <ActivityIndicator color={color.brand} />
            <Words>Finding the address…</Words>
          </View>
        ) : found.address ? (
          <View style={box.row}>
            <Icon size={20} source={icons.pin} tint={color.brand} />
            <Words style={styles.address}>{found.address}</Words>
          </View>
        ) : (
          <Field label="We do not know this address. Write what the driver looks for" maxLength={300} onChangeText={setOwn} placeholder="Building, street and area" value={own} />
        )}
        <Button disabled={address.length < 3} icon={icons.check} label={confirm} onPress={() => onPick({ ...point, address })} />
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.6 },
  place: { alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 58, paddingVertical: 8 },
  dashed: { borderTopColor: color.line, borderTopWidth: 1 },
  placeName: { color: color.text, fontSize: 14.5, fontWeight: '600' },
  route: { backgroundColor: color.white, borderColor: color.line, borderRadius: 18, borderWidth: 1, margin: 16, marginBottom: 0, paddingLeft: 16, paddingRight: 6 },
  routeRow: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52 },
  routeText: { color: color.text, flex: 1, fontSize: 14, fontWeight: '500' },
  dot: { borderRadius: 6, height: 12, width: 12 },
  line: { backgroundColor: color.line, height: 1, marginLeft: 24 },
  input: { color: color.text, flex: 1, fontSize: 15, minHeight: 50, padding: 0 },
  clear: { backgroundColor: 'transparent' },
  pills: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  pill: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    flexShrink: 1,
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 14,
  },
  pillText: { color: color.text, flexShrink: 1, fontSize: 13, fontWeight: '600' },
  list: { paddingHorizontal: 16, paddingTop: 10 },
  wait: { marginTop: 10 },
  labels: { marginTop: 14 },
  middle: { alignItems: 'center', bottom: '50%', left: 0, position: 'absolute', right: 0 },
  needleHead: { backgroundColor: color.white, borderColor: color.brand, borderRadius: 13, borderWidth: 8, boxShadow: '0px 3px 8px #00001A55', height: 26, width: 26 },
  needle: { backgroundColor: color.navy, height: 18, width: 3 },
  bar: { flexDirection: 'row', gap: 10, left: 16, position: 'absolute', right: 16 },
  back: { transform: [{ rotate: '90deg' }] },
  find: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 22,
    boxShadow: '0px 2px 8px #00001A33',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    height: 44,
    paddingHorizontal: 16,
  },
  findText: { color: color.textMuted, flex: 1, fontSize: 14, fontWeight: '500' },
  locate: { bottom: 14, position: 'absolute', right: 16 },
  card: { backgroundColor: color.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, boxShadow: '0px -4px 16px #00001A1F', gap: 12, padding: 16 },
  address: { color: color.text, flex: 1, fontSize: 14 },
}))
