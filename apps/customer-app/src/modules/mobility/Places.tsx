import { useCallback, useEffect, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { z } from 'zod'
import type { Place } from '@shared/contracts/mobility'
import { foundPlaceSchema } from '@shared/contracts/places'
import { api } from '../../api'
import { Button, color } from '../../ui'
import { StreetMap } from './StreetMap'
import { locate } from './location'
import type { Point } from './map'
import { shortName } from './model'
import { Chip, Field, Footer, Header, IconButton, Page, Row, Words, box, icons, text, useBack } from './parts'
import { useTaxi } from './store'
import { messageOf, useAction } from './useLoad'

const labels = ['Home', 'Work'] as const
const labelIcon = (label: string) => (label === 'Home' ? icons.house : icons.work)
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

/** Finds a place by name, from the saved ones, from the phone or on the map. */
export function PlacePicker({ title, near, onPick, onClose }: { title: string; near: Point; onPick: (place: Place) => void; onClose: () => void }) {
  const { places, recent, remember, removePlace, savePlace } = useTaxi()
  const [words, setWords] = useState('')
  const [mapAt, setMapAt] = useState<Point>()
  const [saving, setSaving] = useState<string>()
  const { busy, error, run } = useAction()
  const found = useSearch(words.trim(), near)

  const back = useCallback(() => {
    if (mapAt) setMapAt(undefined)
    else onClose()
  }, [mapAt, onClose])
  useBack(back)

  const pick = ({ latitude, longitude, address }: Place) => {
    const place = { address, latitude, longitude }
    if (saving) savePlace({ ...place, label: saving })
    remember(place)
    onPick(place)
  }
  const here = () =>
    run(async () => {
      const point = await locate()
      const address = await addressAt(point)
      if (address) pick({ ...point, address })
      else setMapAt(point) // The customer writes the address there.
    })

  if (mapAt) return <OnMap at={mapAt} onBack={back} onPick={pick} title={title} />
  return (
    <Page>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
        <Header onBack={back} title={saving ? `Where is ${saving.toLowerCase()}?` : title} />
        <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
          <Field autoCorrect={false} autoFocus label="Search" maxLength={100} onChangeText={setWords} placeholder="Street, area or landmark" value={words} />
          <Row icon={icons.locate} onPress={() => void here()} title={busy ? 'Finding you...' : 'Use my current location'} />
          <Row icon={icons.map} onPress={() => setMapAt(near)} title="Choose on the map" />
          {(error || found?.error) && <Words style={text.error}>{error || found?.error}</Words>}
          {found && !found.error && found.places.length === 0 && <Words>Nothing found. Try another name or choose it on the map.</Words>}
          {found?.places.map((place) => (
            <Row body={place.address} icon={icons.pin} key={`${place.latitude},${place.longitude}`} onPress={() => pick({ ...place, address: fullAddress(place) })} title={place.name} />
          ))}
          {words.trim().length < 3 && (
            <>
              {places.map((place) => (
                <Row
                  body={place.address}
                  icon={labelIcon(place.label)}
                  key={place.label}
                  onPress={() => pick(place)}
                  right={<IconButton icon={icons.trash} label={`Remove ${place.label}`} onPress={() => removePlace(place.label)} tint={color.textMuted} />}
                  title={place.label}
                />
              ))}
              <View style={box.row}>
                {labels
                  .filter((label) => !places.some((place) => place.label === label))
                  .map((label) => (
                    <Chip key={label} label={`Add ${label.toLowerCase()}`} on={saving === label} onPress={() => setSaving(saving === label ? undefined : label)} />
                  ))}
              </View>
              {recent.map((place) => (
                <Row body={place.address} icon={icons.history} key={place.address} onPress={() => pick(place)} title={shortName(place.address)} />
              ))}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  )
}

/** The name of a shop is not always part of its address. */
const fullAddress = ({ name, address }: { name: string; address: string }) =>
  (address.startsWith(name) ? address : `${name}, ${address}`).slice(0, 300)

function OnMap({ title, at, onPick, onBack }: { title: string; at: Point; onPick: (place: Place) => void; onBack: () => void }) {
  const [fit] = useState([at])
  const [point, setPoint] = useState(at)
  const [address, setAddress] = useState('')

  useEffect(() => {
    let isCurrent = true
    void addressAt(point).then((found) => isCurrent && found && setAddress(found))
    return () => {
      isCurrent = false
    }
  }, [point])

  const isReady = address.trim().length >= 3
  return (
    <Page>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
        <Header onBack={onBack} title={title} />
        <StreetMap fit={fit} onCenter={setPoint} style={box.fill} />
        <Footer>
          <Words>Move the map until the pin is at the right place.</Words>
          <Field label="Address the driver sees" maxLength={300} onChangeText={setAddress} placeholder="Building, street and area" value={address} />
          <Button disabled={!isReady} icon={icons.check} label="Use this place" onPress={() => onPick({ ...point, address: address.trim() })} />
        </Footer>
      </KeyboardAvoidingView>
    </Page>
  )
}
