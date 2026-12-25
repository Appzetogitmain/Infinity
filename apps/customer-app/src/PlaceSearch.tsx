/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import type { Ref } from 'react'
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native'
import type { TextInputInstance } from 'react-native'
import { foundPlaceSchema } from '@shared/contracts/places'
import { z } from 'zod'
import { api } from './api'
import { locate } from './kit/location'
import { t } from './language'
import location from './NativeLocation'
import { metresBetween, named, nearby, showDistance, toPlace } from './places'
import type { Place, Point, Spot } from './places'
import { Icon, Label, Text, color, themed, tone } from './ui'

/** Middle of India, for phones that do not share where they are. */
export const INDIA: Point = { latitude: 22.6, longitude: 78.9 }

const MAX_WAIT_MS = 8000 // then the phone is asked instead
const LINE_WAIT_MS = 3000 // the same for one address, which the phone finds at the same time

/** What our server says, or undefined when it has no answer or takes too long. */
const ask = <T extends z.ZodType>(path: string, schema: T) =>
  Promise.race([
    api(path, schema).catch(() => undefined),
    new Promise<undefined>((done) => setTimeout(() => done(undefined), MAX_WAIT_MS)),
  ])

/** Where the phone is. On Android the page asks for the permission first, an iPhone asks by itself. */
export const phonePoint = () => location?.here() ?? locate()

const query = ({ latitude, longitude }: Point) => `latitude=${latitude}&longitude=${longitude}`

const phoneLineAt = async ({ latitude, longitude }: Point) =>
  (await location?.address(latitude, longitude)) ?? ''

/** Full address of a point: from Google through our server, or else from the phone. */
export async function lineAt(point: Point) {
  const server = ask(`/places/at?${query(point)}`, foundPlaceSchema).then((found) => found?.address)
  const phone = phoneLineAt(point).catch(() => '')
  const early = new Promise<undefined>((done) => setTimeout(() => done(undefined), LINE_WAIT_MS))
  return (await Promise.race([server, early])) || (await phone) || (await server) || ''
}

/** Asks only the phone, because a list needs many at once and Google costs money for each. */
export const describe = async (spot: Spot): Promise<Place> =>
  named(spot.name, await phoneLineAt(spot).catch(() => ''), spot)

/** Name and address of a point. A known place next to it, like a shop, gives it its name. */
export async function placeAt(point: Point): Promise<Place> {
  const [line, [spot]] = await Promise.all([lineAt(point), nearby(point).catch(() => [])])
  if (spot && spot.metres < 25) return named(spot.name, line, point)
  const place = toPlace(line, point)
  if (!place.name) throw new Error('No address found')
  return place
}

/** What Google finds. Without its answer: the known places close by, then what the phone finds. */
async function find(text: string, near?: Point) {
  const { latitude, longitude } = near ?? INDIA
  // The server wants at least 3 letters.
  if (text.length >= 3) {
    const path = `/places?q=${encodeURIComponent(text)}&${query({ latitude, longitude })}`
    const google = await ask(path, z.array(foundPlaceSchema))
    if (google?.length) return google.map((each) => named(each.name, each.address, each))
  }
  const words = text.toLowerCase()
  const [spots, found] = await Promise.all([
    near ? nearby(near).catch(() => []) : [],
    location?.search(text, latitude, longitude).catch(() => []) ?? [],
  ])
  const close = spots.filter(({ name }) => name.toLowerCase().includes(words)).slice(0, 5)
  const places = [
    ...(await Promise.all(close.map(describe))),
    ...found.map((each) => toPlace(each.line, each)),
  ]
  const key = ({ name, address }: Place) => `${name}, ${address}`
  return places.filter(
    (place, i) => place.name && places.findIndex((other) => key(other) === key(place)) === i
  )
}

/** Field to search in a list. */
export function SearchField({
  label,
  text,
  onChange,
  ref,
}: {
  label: string
  text: string
  onChange: (text: string) => void
  ref?: Ref<TextInputInstance>
}) {
  return (
    <View style={styles.field}>
      <Icon source={require('./images/search.png')} size={25} tint={color.brand} />
      <TextInput
        accessibilityLabel={t(label)}
        cursorColor={color.brand}
        maxFontSizeMultiplier={1.2}
        maxLength={80}
        onChangeText={onChange}
        placeholder={`${t(label)}...`}
        placeholderTextColor={color.textMuted}
        ref={ref}
        returnKeyType="search"
        style={styles.input}
        value={text}
      />
    </View>
  )
}

/** What fits the typed text. Waits for a short break in the typing. */
export function PlaceResults({
  text,
  near,
  onPick,
}: {
  text: string
  near?: Point
  onPick: (place: Place) => void
}) {
  const [result, setResult] = useState<{ text: string; places: Place[] }>()

  useEffect(() => {
    let old = false
    const timer = setTimeout(() => {
      void find(text, near).then((places) => !old && setResult({ text, places }))
    }, 400)
    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [near, text])

  if (result?.text !== text) return <ActivityIndicator color={color.brand} style={styles.wait} />
  if (result.places.length === 0) {
    return (
      <Text accessibilityLiveRegion="polite" style={styles.none}>
        {t('No place found for “{text}”. Try the name of the area or street.', { text })}
      </Text>
    )
  }
  return (
    <View style={styles.card}>
      {result.places.map((place, i) => (
        <PlaceRow
          first={i === 0}
          key={i}
          note={near && showDistance(metresBetween(near, place))}
          onPress={() => onPick(place)}
          text={place.address}
          title={place.name}
        />
      ))}
    </View>
  )
}

export function PlaceRow({
  title,
  text,
  note,
  icon = require('./images/place.png'),
  first = false,
  onPress,
  onRemove,
}: {
  title: string
  text: string
  note?: string // below the icon
  icon?: number
  first?: boolean
  onPress: () => void
  onRemove?: () => void
}) {
  return (
    <View style={[styles.row, !first && styles.divided]}>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.place, pressed && styles.pressed]}
      >
        <View style={styles.side}>
          <Icon source={icon} size={20} tint={color.textMuted} />
          {note && <Label style={styles.note}>{note}</Label>}
        </View>
        <View style={styles.fill}>
          <Label style={styles.title}>{title}</Label>
          {text !== '' && (
            <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.text}>
              {text}
            </Text>
          )}
        </View>
      </Pressable>
      {onRemove && (
        <Pressable
          accessibilityLabel={`${t('Remove')} ${t(title)}`}
          accessibilityRole="button"
          hitSlop={10}
          onPress={onRemove}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Label style={styles.remove}>Remove</Label>
        </Pressable>
      )}
    </View>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },

  field: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 22,
    borderWidth: 1,
    boxShadow: `0px 2px 8px ${tone('#04403A1F')}`,
    flexDirection: 'row',
    gap: 8,
    height: 44,
    paddingHorizontal: 9,
  },
  input: { color: '#00002B', flex: 1, fontSize: 15, height: '100%', padding: 0 },

  wait: { marginTop: 40 },
  none: {
    color: color.textMuted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 40,
    textAlign: 'center',
  },

  card: { backgroundColor: color.white, borderRadius: 14, overflow: 'hidden' },
  row: { alignItems: 'center', flexDirection: 'row', paddingRight: 14 },
  divided: { borderColor: tone('#E6F3EE'), borderTopWidth: 1 },
  place: { flex: 1, flexDirection: 'row', paddingVertical: 15 },
  side: { alignItems: 'center', gap: 3, paddingTop: 2, width: 52 },
  note: { color: color.textMuted, fontSize: 10.5 },
  title: { color: '#00002B', fontSize: 14.5, fontWeight: '600' },
  text: { color: color.textMuted, fontSize: 13.5, lineHeight: 17, marginTop: 3 },
  remove: { color: color.red, fontSize: 12.5, fontWeight: '600' },
}))
