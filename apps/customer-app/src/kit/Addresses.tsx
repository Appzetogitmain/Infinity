import { useState } from 'react'
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { addressSchema } from '@shared/contracts/addresses'
import type { Address } from '@shared/contracts/addresses'
import { PlaceResults, SearchField, lineAt } from '../PlaceSearch'
import { toFields } from '../places'
import type { Point } from '../places'
import { Button, Icon, Label, color } from '../ui'
import { locate } from './location'
import { Chip, Field, Header, IconButton, Notice, Words, box, icons, text } from './parts'
import { HERE } from './addressBook'
import type { AddressBook } from './addressBook'
import { messageOf } from './useLoad'

const labels = ['Home', 'Work', 'Other']
export const iconOf = (label: string) => (label === 'Home' ? icons.house : label === 'Work' ? icons.work : icons.pin)

/** The addresses saved on this phone. Tapping one delivers there. */
export function Addresses({ book, back, onNew }: { book: AddressBook; back: () => void; onNew: () => void }) {
  const { address: chosen, addresses, here, removeAddress, selectAddress } = book
  const { bottom } = useSafeAreaInsets()
  return (
    <>
      <Header onBack={back} title="Your addresses" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
        <Button icon={icons.plus} label="Add a new address" onPress={onNew} />
        {addresses.length === 0 && !here && (
          <Notice body="Add where we should come. It is saved on this phone." icon={icons.pin} title="No address yet" />
        )}
        {[...(here ? [here] : []), ...addresses].map((address) => (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: address.id === chosen?.id }}
            key={address.id}
            onPress={() => {
              selectAddress(address.id)
              back()
            }}
            style={[box.card, box.row, address.id === chosen?.id && styles.chosen]}
          >
            <Icon size={22} source={address.id === HERE ? icons.locate : iconOf(address.label)} tint={color.purple} />
            <View style={box.fill}>
              <Label style={text.strong}>{address.label || 'Address'}</Label>
              <Words>{[address.line, address.landmark, `${address.city} ${address.pincode}`].filter(Boolean).join(', ')}</Words>
            </View>
            {address.id !== HERE && (
              <IconButton
                icon={icons.trash}
                label={`Delete ${address.label || 'address'}`}
                onPress={() =>
                  Alert.alert('Delete this address?', address.line, [
                    { style: 'cancel', text: 'Cancel' },
                    { onPress: () => removeAddress(address.id), style: 'destructive', text: 'Delete' },
                  ])
                }
                tint={color.error}
              />
            )}
          </Pressable>
        ))}
      </ScrollView>
    </>
  )
}

const empty = { city: '', landmark: '', line: '', pincode: '' }
/** Fills a field, unless the customer changed what we filled in before. */
const fill = (now: string, before: string, next: string) => (now === before ? next : now)

export function NewAddress({ book, back }: { book: AddressBook; back: () => void }) {
  const { address: chosen, saveAddress } = book
  const { bottom } = useSafeAreaInsets()
  const [label, setLabel] = useState('Home')
  const [fields, setFields] = useState(empty)
  const [location, setLocation] = useState<Address['location']>()
  const [query, setQuery] = useState('')
  const [filled, setFilled] = useState({ city: '', line: '', pincode: '' }) // by us, from the place
  const [locating, setLocating] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof Address, string>>>({})

  const input = (name: keyof typeof empty) => ({
    error: errors[name] ?? '',
    onChangeText: (value: string) => {
      setFields((now) => ({ ...now, [name]: value }))
      setErrors((now) => ({ ...now, [name]: '' }))
    },
    value: fields[name],
  })

  /** Keeps the place that `find` gives and fills in its address. */
  const use = async (find: () => Promise<Point & { name?: string }>) => {
    setLocating(true)
    try {
      const { latitude, longitude, name = '' } = await find()
      setQuery('')
      const next = toFields(await lineAt({ latitude, longitude }).catch(() => ''))
      // The name of a shop is not always part of its address.
      if (!next.line.includes(name)) next.line = [name, next.line].filter(Boolean).join(', ')
      next.line = next.line.slice(0, 200)
      // Together with the address, so one place is never saved with the address of another.
      setLocation({ latitude, longitude })
      setFilled(next)
      setFields((now) => ({
        ...now,
        city: fill(now.city, filled.city, next.city),
        line: fill(now.line, filled.line, next.line),
        pincode: fill(now.pincode, filled.pincode, next.pincode),
      }))
      setErrors({})
    } catch (error) {
      setErrors((now) => ({ ...now, location: messageOf(error) }))
    }
    setLocating(false)
  }

  const save = () => {
    const checked = addressSchema.safeParse({ ...fields, label, location })
    if (checked.success) {
      saveAddress(checked.data)
      return back()
    }
    const wrong = Object.fromEntries(checked.error.issues.map(({ path, message }) => [String(path[0]), message]))
    setErrors({ ...wrong, ...(location ? {} : { location: 'Search for the place or tap "Use my current location" first.' }) })
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
      <Header onBack={back} title="New address" />
      <ScrollView
        contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={box.card}>
          <View style={box.row}>
            <Icon size={22} source={location ? icons.check : icons.locate} tint={location ? color.success : color.purple} />
            <View style={box.fill}>
              <Label style={text.strong}>{location ? 'Location saved' : 'Where should we come?'}</Label>
              <Words>Search for the place, or tap the button when you are there. Whoever comes is sent to this point.</Words>
            </View>
          </View>
          <SearchField label="Search for area, street name" onChange={setQuery} text={query} />
          {query.trim() !== '' && !locating && (
            <PlaceResults near={location ?? chosen?.location} onPick={(place) => void use(async () => place)} text={query.trim()} />
          )}
          <Button
            busy={locating}
            icon={icons.locate}
            label={location ? 'Update location' : 'Use my current location'}
            onPress={() => void use(locate)}
          />
          {errors.location ? <Words style={text.error}>{errors.location}</Words> : null}
        </View>
        <View style={box.row}>
          {labels.map((name) => (
            <Chip key={name} label={name} on={name === label} onPress={() => setLabel(name)} />
          ))}
        </View>
        <Field autoComplete="street-address" label="House, building and street" maxLength={200} {...input('line')} />
        <Field label="Landmark (optional)" maxLength={100} {...input('landmark')} />
        <View style={styles.pair}>
          <Field label="City" maxLength={80} style={box.fill} {...input('city')} />
          <Field
            autoComplete="postal-code"
            keyboardType="number-pad"
            label="Pincode"
            maxLength={6}
            style={box.fill}
            {...input('pincode')}
          />
        </View>
        <Button disabled={locating} icon={icons.check} label="Save address" onPress={save} />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  chosen: { borderColor: color.purple, borderWidth: 1.6 },
  pair: { flexDirection: 'row', gap: 12 },
})
