/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Camera, Map, UserLocation } from '@maplibre/maplibre-react-native'
import type { CameraRef } from '@maplibre/maplibre-react-native'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import type { ScrollViewInstance, TextInputInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { showPhone, toPhone } from './auth'
import type { User } from './auth'
import { t } from './language'
import { metresBetween } from './places'
import type { Address, Place, Point } from './places'
import { INDIA, SearchField, PlaceResults, placeAt } from './PlaceSearch'
import { Popup } from './Popup'
import { RevealScreen, rise } from './RevealScreen'
import { Button, Icon, Label, Text, color, themed, tone } from './ui'

const PIN = 46
const STREET = 17 // zoom that shows single buildings
const BAR = 54 // height of the title
const SHIFT = 50 // how far the top moves up when the sheet opens
const UNDER = 24 // part of the map under the round corners of the sheet

const labels = [
  { name: 'Home', icon: require('./images/home.png') },
  { name: 'Work', icon: require('./images/work.png') },
  { name: 'Other', icon: require('./images/place.png') },
] as const

/**
 * Map to put the pin on the exact place, with a sheet for the details. The map moves, the pin stays
 * in its middle. Pulling the sheet up makes the map small.
 */
export function AddAddressScreen({
  user,
  here,
  from,
  onLocate,
  onSave,
  onClose,
}: {
  user: User
  here?: Place // place of the phone, when known
  from: { x: number; y: number }
  onLocate: () => void // looks for it again
  onSave: (address: Address) => void
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const camera = useRef<CameraRef>(null)
  const search = useRef<TextInputInstance>(null)
  const input = useRef<TextInputInstance>(null)
  const form = useRef<ScrollViewInstance>(null)
  const inputTop = useRef(0) // in the form
  const touch = useRef(0) // where a finger began to pull the sheet
  const lookup = useRef(0) // number of the last search for the name of a point
  const sheet = useAnimatedValue(0) // 0 is down, 1 is up
  const [first] = useState(here)
  const [point, setPoint] = useState<Point | undefined>(here)
  const [place, setPlace] = useState<Place | undefined>(here)
  const [hint, setHint] = useState('')
  const [up, setUp] = useState(false)
  const [typing, setTyping] = useState(false) // the keyboard is open
  const [text, setText] = useState('')
  const [details, setDetails] = useState('')
  const [error, setError] = useState('')
  const [label, setLabel] = useState<Address['label']>('Home')
  const [other, setOther] = useState<Address['receiver']>() // someone else who gets the delivery
  const [asking, setAsking] = useState<Address['receiver']>() // what its popup starts with
  const receiver = other ?? { name: user.name, phone: user.phone }

  const big = Math.round(height * 0.355) // visible height of the map while the sheet is down
  const small = Math.round(height * 0.205)
  const top = insets.top + BAR + 44 + 14 // where the map begins
  const footer = (typing ? 0 : insets.bottom) + 80

  // The keyboard leaves little room above the button, so the field moves to the top of the sheet.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      setTyping(true)
      if (input.current?.isFocused()) form.current?.scrollTo({ y: inputTop.current - 8 })
    })
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])

  const move = (next: boolean) => {
    if (next === up) return
    setUp(next)
    // Not native: the search field also gets narrower.
    Animated.timing(sheet, { duration: 260, toValue: Number(next), useNativeDriver: false }).start()
  }
  const between = (down: number, high: number) =>
    sheet.interpolate({ inputRange: [0, 1], outputRange: [down, high] })

  const fly = ({ latitude, longitude }: Point) =>
    camera.current?.flyTo({ center: [longitude, latitude], duration: 700, zoom: STREET })

  /** Puts the pin on a place that is already known. */
  const go = (next: Place) => {
    lookup.current++
    setPoint(next)
    setPlace(next)
    fly(next)
  }

  const arrive = useEffectEvent(fly)
  // The place of the phone was not known yet when this page opened, or was looked up again.
  useEffect(() => {
    if (here && here !== first) arrive(here)
  }, [first, here])

  const settle = (next: Point, zoom: number) => {
    if (point && metresBetween(point, next) < 3) return
    const id = ++lookup.current
    setPoint(next)
    setPlace(undefined)
    if (zoom < 14) return setHint('Move the map closer to your street')
    setHint('Finding the address...')
    placeAt(next)
      .catch(() => ({ ...next, name: 'Pinned location', address: '' }))
      .then((found) => id === lookup.current && setPlace(found))
  }

  return (
    <>
      <RevealScreen
        bare
        from={from}
        onBack={() => {
          setText('')
          return text !== ''
        }}
        onClose={onClose}
        white
      >
        {(during, close) => {
          const save = () => {
            if (!place) return
            if (details.trim() === '') {
              setError('Please enter the floor, flat or building')
              input.current?.focus()
              return
            }
            Keyboard.dismiss()
            onSave({ ...place, id: `${Date.now()}`, label, details: details.trim(), receiver })
            close()
          }
          return (
            <Animated.View style={[styles.fill, rise(during, 0.45)]}>
              <KeyboardAvoidingView behavior="padding" style={styles.fill}>
                <View style={styles.fill}>
                  <Animated.View
                    style={[
                      styles.map,
                      {
                        height: big + UNDER,
                        top,
                        transform: [
                          { translateY: between(0, small * 0.6 - SHIFT - (big + UNDER) / 2) },
                        ],
                      },
                    ]}
                  >
                    <Map
                      androidView="texture"
                      attributionPosition={{ bottom: UNDER + 8, left: 8 }}
                      compass={false}
                      logo={false}
                      mapStyle="https://tiles.openfreemap.org/styles/bright"
                      onRegionDidChange={({ nativeEvent: { center, zoom } }) =>
                        settle({ longitude: center[0], latitude: center[1] }, zoom)
                      }
                      onRegionWillChange={({ nativeEvent }) => {
                        if (!nativeEvent.userInteraction) return
                        Keyboard.dismiss()
                        move(false)
                      }}
                      style={styles.fill}
                      touchPitch={false}
                      touchRotate={false}
                    >
                      <Camera
                        initialViewState={{
                          center: [(first ?? INDIA).longitude, (first ?? INDIA).latitude],
                          zoom: first ? STREET : 4,
                        }}
                        ref={camera}
                      />
                      {here && <UserLocation />}
                    </Map>
                    <View style={styles.pin}>
                      <View style={styles.tip}>
                        <Label style={styles.tipText}>
                          Move pin to your exact delivery location
                        </Label>
                      </View>
                      <View style={styles.tipPoint} />
                      <Icon source={require('./images/pin.png')} size={PIN} tint={color.brand} />
                    </View>
                    {place && !up && (
                      <View style={styles.spot}>
                        <Label style={styles.spotText}>{place.name}</Label>
                      </View>
                    )}
                  </Animated.View>

                  <Animated.View
                    onTouchMove={({ nativeEvent: { pageY } }) => {
                      if (Math.abs(pageY - touch.current) > 12) move(pageY < touch.current)
                    }}
                    onTouchStart={({ nativeEvent: { pageY } }) => {
                      touch.current = pageY
                    }}
                    style={[
                      styles.sheet,
                      {
                        top: top - SHIFT + small,
                        transform: [{ translateY: between(SHIFT + big - small, 0) }],
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        onLocate()
                        if (here) go(here)
                      }}
                      style={({ pressed }) => [styles.locate, pressed && styles.pressed]}
                      accessibilityRole="button"
                    >
                      <Icon source={require('./images/locate.png')} size={19} tint={color.brand} />
                      <Label style={styles.locateText}>Use current location</Label>
                    </Pressable>
                    <View style={styles.handle} />
                    <ScrollView
                      contentContainerStyle={[styles.form, { paddingBottom: footer + 16 }]}
                      keyboardDismissMode="on-drag"
                      keyboardShouldPersistTaps="handled"
                      ref={form}
                      scrollEnabled={up}
                      showsVerticalScrollIndicator={false}
                    >
                      <Label style={styles.caption}>Delivery details</Label>
                      <Card
                        icon={require('./images/pin.png')}
                        onPress={() => search.current?.focus()}
                        tint={color.brand}
                      >
                        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.cardText}>
                          {place ? (
                            <>
                              <Text style={styles.strong}>{place.name}</Text>
                              {place.address !== '' && `, ${place.address}`}
                            </>
                          ) : (
                            hint || 'Move the map to your street, or search for it'
                          )}
                        </Text>
                      </Card>

                      <TextInput
                        accessibilityLabel={t('Address details')}
                        cursorColor={color.brand}
                        maxFontSizeMultiplier={1.2}
                        maxLength={120}
                        onChangeText={(next) => {
                          setDetails(next)
                          setError('')
                        }}
                        onFocus={() => move(true)}
                        onLayout={({ nativeEvent }) => {
                          inputTop.current = nativeEvent.layout.y
                        }}
                        placeholder={t('Address details*')}
                        placeholderTextColor={color.textMuted}
                        ref={input}
                        style={[styles.input, error !== '' && styles.wrong]}
                        value={details}
                      />
                      <Label
                        accessibilityLiveRegion="polite"
                        style={[styles.example, error !== '' && styles.error]}
                      >
                        {error || 'E.g. Floor, Company name, Tower'}
                      </Label>

                      <Label style={styles.caption}>Who should we contact for this delivery?</Label>
                      <View style={styles.choices}>
                        <Choice
                          label="Myself"
                          onPress={() => setOther(undefined)}
                          selected={!other}
                        />
                        <Choice
                          label="Someone else"
                          onPress={() => setAsking(other ?? { name: '', phone: '' })}
                          selected={other !== undefined}
                        />
                      </View>

                      <Label style={styles.caption}>Receiver details for this address</Label>
                      <Card
                        icon={require('./images/phone-call.png')}
                        onPress={() => setAsking(receiver)}
                        tint={color.navy}
                      >
                        <Label style={styles.cardText}>
                          {receiver.name}, <Text style={styles.strong}>{receiver.phone}</Text>
                        </Label>
                      </Card>

                      <Label style={styles.caption}>Save address as</Label>
                      <View style={styles.labels}>
                        {labels.map(({ name, icon }) => {
                          const selected = name === label
                          return (
                            <Pressable
                              accessibilityRole="radio"
                              accessibilityState={{ checked: selected }}
                              key={name}
                              onPress={() => setLabel(name)}
                              style={({ pressed }) => [
                                styles.label,
                                selected && styles.labelSelected,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Icon
                                source={icon}
                                size={14}
                                tint={selected ? color.brand : color.navy}
                              />
                              <Label
                                style={[styles.labelText, selected && styles.labelTextSelected]}
                              >
                                {name}
                              </Label>
                            </Pressable>
                          )
                        })}
                      </View>
                    </ScrollView>
                  </Animated.View>

                  <View style={[styles.footer, { height: footer }]}>
                    <Button
                      disabled={!place}
                      icon={require('./images/check.png')}
                      label="Save address"
                      onPress={save}
                    />
                  </View>

                  {text.trim() !== '' && (
                    <View style={[styles.results, { paddingTop: up ? top - SHIFT : top }]}>
                      <ScrollView
                        contentContainerStyle={[
                          styles.found,
                          { paddingBottom: insets.bottom + 24 },
                        ]}
                        keyboardShouldPersistTaps="handled"
                      >
                        <PlaceResults
                          near={here}
                          onPick={(next) => {
                            Keyboard.dismiss()
                            setText('')
                            go(next)
                          }}
                          text={text.trim()}
                        />
                      </ScrollView>
                    </View>
                  )}
                  <Animated.View
                    style={[
                      styles.top,
                      { height: top, transform: [{ translateY: between(0, -SHIFT) }] },
                    ]}
                  >
                    <Animated.View
                      style={[styles.bar, { marginTop: insets.top, opacity: between(1, 0) }]}
                    >
                      <Label accessibilityRole="header" style={styles.heading}>
                        Select delivery location
                      </Label>
                    </Animated.View>
                  </Animated.View>
                  <Pressable
                    accessibilityLabel={t('Back')}
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={close}
                    style={({ pressed }) => [
                      styles.back,
                      { top: insets.top + (BAR - 24) / 2 },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Icon source={require('./images/arrow.png')} size={24} tint={color.navy} />
                  </Pressable>

                  <Animated.View
                    style={[
                      styles.search,
                      {
                        left: between(12, 44),
                        top: between(insets.top + BAR, insets.top + BAR - SHIFT + 1),
                      },
                    ]}
                  >
                    <SearchField label="Search for area, street name" onChange={setText} ref={search} text={text} />
                  </Animated.View>
                </View>
              </KeyboardAvoidingView>
            </Animated.View>
          )
        }}
      </RevealScreen>
      {asking && (
        <Receiver
          current={asking}
          onClose={() => setAsking(undefined)}
          onSave={(next) => {
            setOther(next)
            setAsking(undefined)
          }}
        />
      )}
    </>
  )
}

function Card({
  icon,
  tint,
  onPress,
  children,
}: {
  icon: number
  tint: string
  onPress: () => void
  children: ReactNode
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <Icon source={icon} size={22} tint={tint} />
      <View style={styles.fill}>{children}</View>
      <View style={styles.right}>
        <Icon source={require('./images/chevron.png')} size={20} tint={color.textMuted} />
      </View>
    </Pressable>
  )
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string
  selected: boolean
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
    >
      <View style={styles.ring}>{selected && <View style={styles.dot} />}</View>
      <Label style={styles.choiceText}>{label}</Label>
    </Pressable>
  )
}

/** Popup for the person who takes the delivery. */
function Receiver({
  current,
  onClose,
  onSave,
}: {
  current: Address['receiver']
  onClose: () => void
  onSave: (receiver: Address['receiver']) => void
}) {
  const [name, setName] = useState(current.name)
  const [phone, setPhone] = useState(current.phone)
  const valid = name.trim().length >= 2 && /^[6-9]\d{9}$/.test(phone)

  return (
    <Popup
      onClose={onClose}
      subtitle="Who should we call for this delivery?"
      title="Receiver details"
    >
      <View style={styles.receiver}>
        <TextInput
          accessibilityLabel={t('Name of the receiver')}
          autoCapitalize="words"
          cursorColor={color.brand}
          maxFontSizeMultiplier={1.2}
          maxLength={40}
          onChangeText={setName}
          placeholder={t('Full name')}
          placeholderTextColor={color.textMuted}
          style={styles.input}
          value={name}
        />
        <TextInput
          accessibilityLabel={t('Mobile number of the receiver')}
          cursorColor={color.brand}
          keyboardType="phone-pad"
          maxFontSizeMultiplier={1.2}
          onChangeText={(next) => setPhone(toPhone(next))}
          placeholder={t('Mobile number')}
          placeholderTextColor={color.textMuted}
          style={styles.input}
          value={showPhone(phone)}
        />
      </View>
      <Button
        disabled={!valid}
        icon={require('./images/check.png')}
        label="Save"
        onPress={() => onSave({ name: name.trim(), phone })}
      />
    </Popup>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  right: { transform: [{ rotate: '-90deg' }] },

  top: { backgroundColor: color.white, left: 0, position: 'absolute', right: 0, top: 0 },
  bar: { height: BAR, justifyContent: 'center', paddingLeft: 44, paddingRight: 12 },
  heading: { color: color.navy, fontSize: 19, fontWeight: '700' },
  back: { left: 9, position: 'absolute', transform: [{ rotate: '180deg' }] },
  search: { position: 'absolute', right: 12 },
  results: { backgroundColor: color.white, inset: 0, position: 'absolute' },
  found: { paddingHorizontal: 4 },

  map: { left: 0, overflow: 'hidden', position: 'absolute', right: 0 },
  // Ends in the middle of the map, with the tip of the pin. The picture is not quite centered.
  pin: {
    alignItems: 'center',
    bottom: '50%',
    left: 0,
    marginBottom: -PIN * 0.13,
    pointerEvents: 'none',
    position: 'absolute',
    right: 0,
  },
  tip: {
    backgroundColor: '#1B1F1E',
    borderRadius: 8,
    height: 37,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  tipText: { color: color.white, fontSize: 12.5 },
  tipPoint: {
    backgroundColor: '#1B1F1E',
    height: 10,
    marginBottom: 2,
    marginTop: -5,
    transform: [{ rotate: '45deg' }],
    width: 10,
  },
  spot: {
    alignSelf: 'center',
    backgroundColor: color.white,
    borderColor: color.brand,
    borderRadius: 6,
    borderWidth: 1,
    height: 27,
    justifyContent: 'center',
    marginTop: 12,
    maxWidth: '70%',
    paddingHorizontal: 9,
    pointerEvents: 'none',
    position: 'absolute',
    top: '50%',
  },
  spotText: { color: color.brand, fontSize: 12.5, fontWeight: '600' },

  sheet: {
    backgroundColor: color.white,
    borderTopLeftRadius: UNDER,
    borderTopRightRadius: UNDER,
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  locate: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: color.white,
    borderRadius: 17,
    boxShadow: `0px 2px 8px ${tone('#04403A33')}`,
    flexDirection: 'row',
    gap: 5,
    height: 34,
    paddingHorizontal: 9,
    position: 'absolute',
    top: -44,
  },
  locateText: { color: color.brand, fontSize: 13, fontWeight: '600' },
  handle: {
    alignSelf: 'center',
    backgroundColor: color.line,
    borderRadius: 2,
    height: 4,
    marginVertical: 7,
    width: 37,
  },
  form: { paddingHorizontal: 12 },
  caption: { color: color.textMuted, fontSize: 12.5, marginBottom: 9, marginTop: 4 },
  card: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 9,
    marginBottom: 18,
    minHeight: 48,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  cardText: { color: color.textMuted, fontSize: 13.5, lineHeight: 17 },
  strong: { color: '#00002B', fontWeight: '700' },
  input: {
    borderColor: color.line,
    borderRadius: 12,
    borderWidth: 1,
    color: '#00002B',
    fontSize: 14,
    height: 50,
    paddingHorizontal: 14,
  },
  wrong: { borderColor: color.error },
  example: { color: color.textMuted, fontSize: 11, marginBottom: 14, marginTop: 5 },
  error: { color: color.error },
  choices: { flexDirection: 'row', gap: 18, marginBottom: 18 },
  choice: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  ring: {
    alignItems: 'center',
    borderColor: color.brand,
    borderRadius: 9.5,
    borderWidth: 1.5,
    height: 19,
    justifyContent: 'center',
    width: 19,
  },
  dot: { backgroundColor: color.brand, borderRadius: 5, height: 10, width: 10 },
  choiceText: { color: '#00002B', fontSize: 13 },
  labels: { flexDirection: 'row', gap: 8 },
  label: {
    alignItems: 'center',
    borderColor: color.line,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    height: 36,
    paddingHorizontal: 10,
  },
  labelSelected: { backgroundColor: color.field, borderColor: color.brand },
  labelText: { color: '#00002B', fontSize: 13 },
  labelTextSelected: { color: color.brand, fontWeight: '600' },

  footer: {
    backgroundColor: color.white,
    borderColor: tone('#E6F3EE'),
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    paddingHorizontal: 12,
    paddingTop: 11,
    position: 'absolute',
    right: 0,
  },
  receiver: { gap: 10, marginVertical: 16 },
}))
