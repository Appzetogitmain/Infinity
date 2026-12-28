import { useState } from 'react'
import type { ReactNode } from 'react'
import { facilities, venueInputSchema, venueTypeNames, venueTypes } from '@shared/contracts/fitness'
import type { VenueInput } from '@shared/contracts/fitness'
import { ownedVenueSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { ApiRequestError } from '@shared/contracts/http'
import { Dumbbell } from 'lucide-react-native'
import { api, photoUrl } from '../../api'
import { locate } from '../../location'
import { Box, Button, Choices, Fill, Input, Link, Page, Row, Strong, Text, Thumb } from '../../ui'
import type { Prefill } from '../../signup/model'
import { messageOf } from '../../useLoad'
import { canPickPhoto, uploadPhoto } from './desk'
import { inForm, toPaise, toTime } from './model'

const fields = [
  ['name', 'Name of the gym or studio', {}],
  ['ownerName', 'Owner name', { autoComplete: 'name' }],
  ['phone', 'Phone for customers', { keyboardType: 'phone-pad' }],
  ['addressLine', 'Building and street', {}],
  ['area', 'Area (optional)', {}],
  ['city', 'City', {}],
  ['state', 'State', {}],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
] as const
type Name = (typeof fields)[number][0]
const typeOptions = venueTypes.map((type) => [type, venueTypeNames[type]] as const)
const facilityOptions = facilities.map((name) => [name, name] as const)

/** The form for a new gym or studio, and for changing one. A new one is hidden until an admin approves it. */
export function VenueForm({ phone, ownerName, prefill, venue, onDone, onBack, children }: {
  phone: string
  ownerName: string
  /** From the sign-up, for the first business. */
  prefill?: Prefill | undefined
  venue?: OwnedVenueDto | undefined
  onDone: (id: string) => Promise<void>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const [values, setValues] = useState<Record<Name, string>>({
    addressLine: venue?.addressLine ?? prefill?.addressLine ?? '',
    area: venue?.area ?? '',
    city: venue?.city ?? prefill?.city ?? '',
    name: venue?.name ?? prefill?.businessName ?? '',
    ownerName: venue?.ownerName ?? prefill?.ownerName ?? ownerName,
    phone: venue?.phone ?? phone,
    pincode: venue?.pincode ?? prefill?.pincode ?? '',
    state: venue?.state ?? prefill?.state ?? '',
  })
  const [venueType, setType] = useState(venue?.venueType ?? 'gym')
  const [about, setAbout] = useState(venue?.about ?? '')
  const [has, setHas] = useState<VenueInput['facilities']>(venue?.facilities ?? [])
  const [image, setImage] = useState(venue?.image ?? '')
  const [openTime, setOpen] = useState(venue?.openTime ?? '')
  const [closeTime, setClose] = useState(venue?.closeTime ?? '')
  const [dayPass, setDayPass] = useState(venue ? inForm(venue.dayPassPaise) : '0')
  const [location, setLocation] = useState<VenueInput['location'] | undefined>(venue?.location)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const findPlace = async () => {
    setBusy(true)
    try {
      setLocation(await locate())
      setErrors((now) => ({ ...now, location: '' }))
    } catch (e) {
      setErrors((now) => ({ ...now, location: messageOf(e) }))
    }
    setBusy(false)
  }

  const choosePhoto = async () => {
    setBusy(true)
    try {
      const path = await uploadPhoto()
      if (path) setImage(path)
      setErrors((now) => ({ ...now, image: '' }))
    } catch (e) {
      setErrors((now) => ({ ...now, image: messageOf(e) }))
    }
    setBusy(false)
  }

  const send = async () => {
    const wrong: Record<string, string> = {}
    const opens = toTime(openTime)
    const closes = toTime(closeTime)
    const dayPassPaise = toPaise(dayPass.trim() || '0')
    if (opens === undefined) wrong.openTime = 'Use a 24-hour time such as 06:00.'
    if (closes === undefined) wrong.closeTime = 'Use a 24-hour time such as 22:00.'
    if (dayPassPaise === undefined) wrong.dayPassPaise = 'Enter an amount, such as 199.'
    if (!location) wrong.location = 'Tap "Use my current location" first.'
    const checked = venueInputSchema.safeParse({
      ...values, about, closeTime: closes, dayPassPaise, facilities: has, image: image.trim(), location, openTime: opens, venueType,
    })
    if (!checked.success || Object.keys(wrong).length) {
      const found = Object.fromEntries((checked.error?.issues ?? []).map(({ path, message }) => [String(path[0]), message]))
      if (found.image) found.image = 'The photo link must start with https://'
      return setErrors({ ...found, ...wrong, all: 'Please correct the fields above.' })
    }
    setBusy(true)
    setErrors({})
    try {
      const saved = await api(venue ? `/fitness/partner/venues/${venue.id}` : '/fitness/partner/venues', ownedVenueSchema, {
        body: checked.data,
        method: venue ? 'PUT' : 'POST',
      })
      await onDone(saved.id)
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
    }
    setBusy(false)
  }
  const error = (name: string) => (errors[name] ? { error: errors[name] } : {})
  const field = ([name, label, props]: (typeof fields)[number]) => (
    <Input key={name} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name]} {...props} {...error(name)} />
  )

  return (
    <Page {...(onBack ? { onBack } : {})} title={venue ? 'Gym details' : 'Become a fitness partner'}>
      {!venue && <Text tone="muted">Tell us about your gym or studio. An admin checks it, and then customers can join and book.</Text>}
      {fields.slice(0, 1).map(field)}
      <Choices label="Type" onPress={setType} options={typeOptions} value={venueType} />
      {fields.slice(1).map(field)}

      <Box>
        <Strong>{location ? 'Location saved' : 'Where is it?'}</Strong>
        <Text tone="muted">Be there when you tap this. Customers near this place find you.</Text>
        <Button disabled={busy} label={location ? 'Update location' : 'Use my current location'} onPress={() => void findPlace()} />
        {errors.location ? <Text tone="danger">{errors.location}</Text> : null}
      </Box>

      <Input label="About (optional)" maxLength={600} multiline onChangeText={setAbout} value={about} {...error('about')} />
      <Choices
        label="What you offer"
        onPress={(name) => setHas((now) => (now.includes(name) ? now.filter((other) => other !== name) : [...now, name]))}
        options={facilityOptions}
        value={has}
      />

      <Box>
        <Strong>Timings and day pass</Strong>
        <Text size="caption" tone="muted">24-hour time, such as 06:00 and 22:00. Leave both empty when you are always open.</Text>
        <Input label="Opens at" maxLength={5} onChangeText={setOpen} placeholder="06:00" value={openTime} {...error('openTime')} />
        <Input label="Closes at" maxLength={5} onChangeText={setClose} placeholder="22:00" value={closeTime} {...error('closeTime')} />
        <Input keyboardType="decimal-pad" label="Day pass price (₹). 0 if you sell none." maxLength={9} onChangeText={setDayPass} value={dayPass} {...error('dayPassPaise')} />
      </Box>

      {canPickPhoto ? (
        <Box>
          <Row>
            <Thumb icon={Dumbbell} image={image && photoUrl(image)} size={84} />
            <Fill>
              <Strong>Photo (optional)</Strong>
              <Text size="caption" tone="muted">Customers see it first. JPG, PNG or WebP, up to 5 MB.</Text>
              {image !== '' && <Link danger label="Remove" onPress={() => setImage('')} />}
            </Fill>
          </Row>
          <Button busy={busy} label={image ? 'Change the photo' : 'Choose a photo'} onPress={() => void choosePhoto()} tone="soft" />
          {errors.image ? <Text tone="danger">{errors.image}</Text> : null}
        </Box>
      ) : (
        <Input autoCapitalize="none" keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} onChangeText={setImage} value={image} {...error('image')} />
      )}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label={venue ? 'Save' : 'Submit for approval'} onPress={() => void send()} />
      {children}
    </Page>
  )
}
