/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useEffectEvent, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  PermissionsAndroid,
  Pressable,
  ScrollView,
  View,
} from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AddAddressScreen } from './AddAddressScreen'
import type { User } from './auth'
import { t } from './language'
import location from './NativeLocation'
import { nearby, showDistance, titleOf } from './places'
import type { Address, Place } from './places'
import { SearchField, PlaceResults, PlaceRow, describe, placeAt } from './PlaceSearch'
import { RevealScreen, rise } from './RevealScreen'
import { Icon, Label, Text, color, themed, tone } from './ui'

const { ACCESS_COARSE_LOCATION: COARSE, ACCESS_FINE_LOCATION: FINE } =
  PermissionsAndroid.PERMISSIONS

const labelIcons = {
  Home: require('./images/home.png'),
  Work: require('./images/work.png'),
  Other: require('./images/place.png'),
}

type Here =
  | { state: 'finding' }
  | { state: 'found'; place: Place }
  | { state: 'refused' } // no permission
  | { state: 'failed' } // location is off, or no internet

/** Where the phone is now. Android asks for the exact place only together with the rough one. */
async function findHere(): Promise<Here> {
  if (!location) return { state: 'failed' }
  try {
    const answers = await PermissionsAndroid.requestMultiple([FINE, COARSE])
    if (answers[COARSE] !== 'granted') return { state: 'refused' }
    return { state: 'found', place: await placeAt(await location.here()) }
  } catch {
    return { state: 'failed' }
  }
}

/** Page to pick where services should come: here, a saved address, a place nearby or a searched one. */
export function LocationScreen({
  user,
  from,
  onClose,
  onSave,
}: {
  user: User
  from: { x: number; y: number }
  onClose: () => void
  onSave: (user: User) => void
}) {
  const insets = useSafeAreaInsets()
  const [here, setHere] = useState<Here>({ state: 'finding' })
  const [near, setNear] = useState<(Place & { metres: number })[]>()
  const [text, setText] = useState('')
  const [adding, setAdding] = useState<{ x: number; y: number }>() // point that page opens from
  const [saved, setSaved] = useState(false) // a new address, which closes both pages
  const { addresses = [] } = user
  const place = here.state === 'found' ? here.place : undefined

  useEffect(() => {
    void findHere().then(setHere)
  }, [])

  useEffect(() => {
    if (!place) return
    let old = false
    nearby(place)
      .then((spots) =>
        Promise.all(
          spots
            .slice(0, 10)
            .map(async (spot) => ({ ...(await describe(spot)), metres: spot.metres }))
        )
      )
      .then((places) => !old && setNear(places))
      .catch(() => !old && setNear([]))
    return () => {
      old = true
    }
  }, [place])

  // The page of the new address has closed itself, so this one goes too.
  const finish = useEffectEvent(onClose)
  useEffect(() => {
    if (saved && !adding) finish()
  }, [adding, saved])

  const locate = () => {
    setHere({ state: 'finding' })
    void findHere().then((next) => {
      setHere(next)
      // Android does not ask again after the second no.
      if (next.state === 'refused') {
        Alert.alert(t('Location is not allowed'), t('Allow it for Infinity in the settings.'), [
          { text: t('Cancel'), style: 'cancel' },
          { text: t('Open settings'), onPress: () => void Linking.openSettings() },
        ])
      }
    })
  }

  const remove = (address: Address) =>
    Alert.alert(t('Remove this address?'), `${t(titleOf(address))}: ${address.details}`, [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Remove'),
        style: 'destructive',
        onPress: () =>
          onSave({
            ...user,
            addresses: addresses.filter(({ id }) => id !== address.id),
            place:
              user.place && 'id' in user.place && user.place.id === address.id
                ? undefined
                : user.place,
          }),
      },
    ])

  return (
    <>
      {!saved && (
        <RevealScreen
          bare
          from={from}
          onBack={() => {
            setText('')
            return text !== ''
          }}
          onClose={onClose}
        >
          {(during, close) => {
            const pick = (next: Place) => {
              onSave({ ...user, place: next })
              close()
            }
            return (
              <Animated.View style={[styles.page, { paddingTop: insets.top }, rise(during, 0.45)]}>
                <View style={styles.bar}>
                  <Pressable
                    accessibilityLabel={t('Close')}
                    accessibilityRole="button"
                    hitSlop={12}
                    onPress={close}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Icon source={require('./images/chevron.png')} size={34} tint={color.navy} />
                  </Pressable>
                  <Label accessibilityRole="header" style={styles.heading}>
                    Select a location
                  </Label>
                </View>
                <View style={styles.search}>
                  <SearchField label="Search for area, street name" onChange={setText} text={text} />
                </View>

                <ScrollView
                  contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
                  keyboardDismissMode="on-drag"
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {text.trim() !== '' ? (
                    <PlaceResults near={place} onPick={pick} text={text.trim()} />
                  ) : (
                    <>
                      <View style={styles.card}>
                        <Action
                          icon={require('./images/locate.png')}
                          label="Use current location"
                          onPress={() => (place ? pick(place) : locate())}
                          text={
                            {
                              finding: 'Finding where you are...',
                              found:
                                place && [place.name, place.address].filter(Boolean).join(', '),
                              refused: 'Tap to allow your location',
                              failed: 'Not found. Check that location is on, then tap again.',
                            }[here.state]
                          }
                        />
                        <Action
                          divided
                          icon={require('./images/plus.png')}
                          label="Add Address"
                          onPress={({ nativeEvent: { pageX = 0, pageY = 0 } }) =>
                            setAdding({ x: pageX, y: pageY })
                          }
                        />
                      </View>

                      {addresses.length > 0 && (
                        <>
                          <Label accessibilityRole="header" style={styles.title}>
                            SAVED ADDRESSES
                          </Label>
                          <View style={styles.card}>
                            {addresses.map((address, i) => (
                              <PlaceRow
                                first={i === 0}
                                icon={labelIcons[address.label]}
                                key={address.id}
                                onPress={() => pick(address)}
                                onRemove={() => remove(address)}
                                text={[address.details, address.name, address.address]
                                  .filter((part) => part && part !== titleOf(address))
                                  .join(', ')}
                                title={titleOf(address)}
                              />
                            ))}
                          </View>
                        </>
                      )}

                      {place && near?.length !== 0 && (
                        <>
                          <Label accessibilityRole="header" style={styles.title}>
                            NEARBY LOCATIONS
                          </Label>
                          {near ? (
                            <View style={styles.card}>
                              {near.map(({ metres, ...spot }, i) => (
                                <PlaceRow
                                  first={i === 0}
                                  key={spot.name}
                                  note={showDistance(metres)}
                                  onPress={() => pick(spot)}
                                  text={spot.address}
                                  title={spot.name}
                                />
                              ))}
                            </View>
                          ) : (
                            <ActivityIndicator color={color.brand} style={styles.wait} />
                          )}
                        </>
                      )}
                    </>
                  )}
                </ScrollView>
              </Animated.View>
            )
          }}
        </RevealScreen>
      )}
      {adding && (
        <AddAddressScreen
          from={adding}
          here={place}
          onClose={() => setAdding(undefined)}
          onLocate={locate}
          onSave={(address) => {
            onSave({ ...user, addresses: [...addresses, address], place: address })
            setSaved(true)
          }}
          user={user}
        />
      )}
    </>
  )
}

function Action({
  icon,
  label,
  text,
  divided = false,
  onPress,
}: {
  icon: number
  label: string
  text?: string
  divided?: boolean
  onPress: (event: GestureResponderEvent) => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, divided && styles.divided, pressed && styles.pressed]}
    >
      <View style={styles.side}>
        <Icon source={icon} size={20} tint={color.brand} />
      </View>
      <View style={styles.fill}>
        <Label style={styles.label}>{label}</Label>
        {text && (
          <Text accessibilityLiveRegion="polite" numberOfLines={2} style={styles.text}>
            {text}
          </Text>
        )}
      </View>
      <View style={styles.right}>
        <Icon source={require('./images/chevron.png')} size={20} tint={color.textMuted} />
      </View>
    </Pressable>
  )
}

const styles = themed(() => ({
  fill: { flex: 1 },
  pressed: { opacity: 0.7 },
  right: { alignSelf: 'center', transform: [{ rotate: '-90deg' }] },

  page: { flex: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', gap: 4, height: 54, paddingHorizontal: 5 },
  heading: { color: color.navy, flex: 1, fontSize: 19, fontWeight: '700' },
  search: { paddingHorizontal: 12 },
  content: { paddingHorizontal: 12, paddingTop: 18 },

  card: { backgroundColor: color.white, borderRadius: 14, overflow: 'hidden' },
  action: { flexDirection: 'row', minHeight: 50, paddingRight: 8, paddingVertical: 15 },
  divided: { borderColor: tone('#E6F3EE'), borderTopWidth: 1 },
  side: { alignItems: 'center', width: 52 },
  label: { color: color.brand, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  text: { color: color.textMuted, fontSize: 13.5, lineHeight: 17, marginTop: 3 },

  title: {
    color: color.textMuted,
    fontSize: 12.5,
    letterSpacing: 1.6,
    marginBottom: 14,
    marginLeft: 1,
    marginTop: 16,
  },
  wait: { marginTop: 24 },
}))
