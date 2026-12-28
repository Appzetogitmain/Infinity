import { useState } from 'react'
import type { ReactNode } from 'react'
import { uploadedFileSchema } from '@shared/contracts/files'
import { ApiRequestError } from '@shared/contracts/http'
import { concernNames, concerns, needsRegistration, needsVet, species, speciesNames, workNames, works } from '@shared/contracts/pet-care'
import type { Concern, Species, Work } from '@shared/contracts/pet-care'
import { ownedProviderSchema, providerInputSchema } from '@shared/contracts/pet-care/partner'
import type { OwnedProviderDto, ProviderInput } from '@shared/contracts/pet-care/partner'
import { PawPrint } from 'lucide-react-native'
import { api, photoUrl } from '../../api'
import { locate } from '../../location'
import { Box, Button, Choices, Fill, Input, Page, Row, Strong, Text, Thumb, Toggle } from '../../ui'
import { messageOf, useBusy } from '../../useLoad'
import { dayInForm, inForm, maskDate, toCount, toDay, toList, toPaise } from './model'
import { canPickFile, pickFile, sendFile } from './upload'

const workOptions = works.map((work) => [work, workNames[work]] as const)
const speciesOptions = species.map((kind) => [kind, speciesNames[kind]] as const)
const concernOptions = concerns.map((concern) => [concern, concernNames[concern]] as const)
const AMOUNT = 'Enter an amount in rupees, such as 200. 0 if there is none.'

const toggled = <T,>(list: readonly T[], one: T) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one])

/** Registers someone who works with animals, or changes the details. A new one is hidden until an admin approves it. */
export function ProviderForm({ phone, ownerName, provider, onDone, onBack, children }: {
  phone: string
  ownerName: string
  provider?: OwnedProviderDto | undefined
  onDone: (id: string) => Promise<void>
  onBack?: (() => void) | undefined
  children?: ReactNode
}) {
  const [values, setValues] = useState({
    about: provider?.about ?? '',
    addressLine: provider?.addressLine ?? '',
    area: provider?.area ?? '',
    capacity: String(provider?.capacity ?? 1),
    city: provider?.city ?? '',
    emergencyPhone: provider?.emergencyPhone ?? '',
    homeFeePaise: inForm(provider?.homeFeePaise ?? 0),
    homeRadiusKm: String(provider?.homeRadiusKm ?? 0),
    languages: provider?.languages.join(', ') ?? '',
    name: provider?.name ?? '',
    ownerName: provider?.ownerName ?? ownerName,
    phone: provider?.phone ?? phone,
    pincode: provider?.pincode ?? '',
    registrationNumber: provider?.registrationNumber ?? '',
    registrationUntil: dayInForm(provider?.registrationUntil ?? null),
    state: provider?.state ?? '',
    vetName: provider?.vetName ?? '',
    visitFeePaise: inForm(provider?.visitFeePaise ?? 0),
  })
  const [does, setDoes] = useState<Work[]>(provider?.works ?? [])
  const [animals, setAnimals] = useState<Species[]>(provider?.species ?? ['dog'])
  const [helpsWith, setHelpsWith] = useState<Concern[]>(provider?.concerns ?? [])
  const [takesAggressive, setTakesAggressive] = useState(provider?.takesAggressive ?? false)
  const [image, setImage] = useState(provider?.image ?? '')
  const [location, setLocation] = useState<ProviderInput['location'] | undefined>(provider?.location)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const isClinic = does.includes('veterinary')
  const isVet = needsVet(does)
  const isRegistered = needsRegistration(does)
  const isWalker = does.includes('walking')
  const isTrainer = does.includes('training')
  const hasCenter = isClinic || does.includes('grooming') || isTrainer
  /** Their work is away from their address. */
  const mustGoOut = isWalker || does.some((work) => ['sitting', 'transport', 'livestock'].includes(work))
  const goesOut = hasCenter || mustGoOut || does.includes('photography')
  /** Farm animals, products and policies have their own lists. */
  const hasPets = does.length === 0 || does.some((work) => !['shop', 'livestock', 'insurance'].includes(work))

  const fail = (name: string, message: string) => setErrors((now) => ({ ...now, [name]: message }))
  const findPlace = () =>
    run(async () => {
      try {
        setLocation(await locate())
        fail('location', '')
      } catch (e) {
        fail('location', messageOf(e))
      }
    })
  const choosePhoto = () =>
    pickFile('image/jpeg,image/png,image/webp', (file) =>
      void run(async () => {
        try {
          setImage((await sendFile('/pet-care/partner/photo', uploadedFileSchema, file)).path)
          fail('image', '')
        } catch (e) {
          fail('image', messageOf(e))
        }
      }), { onError: (message) => fail('image', message) })

  const save = () =>
    run(async () => {
      const homeFeePaise = toPaise(values.homeFeePaise)
      const visitFeePaise = toPaise(values.visitFeePaise)
      const homeRadiusKm = toCount(values.homeRadiusKm)
      const capacity = toCount(values.capacity)
      const registrationUntil = toDay(values.registrationUntil)
      const checked = providerInputSchema.safeParse({
        ...values,
        capacity, homeFeePaise, homeRadiusKm, visitFeePaise,
        concerns: isClinic ? helpsWith : [],
        emergencyPhone: isClinic ? values.emergencyPhone.trim() : '',
        image,
        languages: toList(values.languages),
        location,
        photos: provider?.photos ?? [],
        registrationNumber: isRegistered ? values.registrationNumber : '',
        registrationUntil: (isRegistered && registrationUntil) || null,
        species: hasPets ? animals : ['other'],
        takesAggressive: isTrainer && takesAggressive,
        vetName: isVet ? values.vetName : '',
        works: does,
      })
      const wrong: Record<string, string> = {
        ...Object.fromEntries([...(checked.error?.issues ?? [])].reverse().map(({ path, message }) => [String(path[0]), message])),
        // The contract looks at these only once all other fields are right. Said here too, they show with the rest.
        ...(isVet && !values.vetName.trim() ? { vetName: 'Enter the name of the registered vet.' } : {}),
        ...(isRegistered && !values.registrationNumber.trim() ? { registrationNumber: 'Enter the registration number.' } : {}),
        ...(isWalker && !animals.includes('dog') ? { species: 'A walker works with dogs.' } : {}),
        ...(isRegistered && !registrationUntil ? { registrationUntil: 'Write the date as day/month/year, such as 31/03/2028.' } : {}),
        ...(mustGoOut && !homeRadiusKm ? { homeRadiusKm: 'Enter how many km you go.' } : homeRadiusKm === undefined ? { homeRadiusKm: 'Enter whole km, such as 5.' } : {}),
        ...(homeFeePaise === undefined ? { homeFeePaise: AMOUNT } : {}),
        ...(visitFeePaise === undefined ? { visitFeePaise: AMOUNT } : {}),
        ...(capacity ? {} : { capacity: 'Enter a number, at least 1.' }),
        ...(location ? {} : { location: 'Tap "Use my current location" first.' }),
      }
      if (!checked.success || Object.keys(wrong).length) return setErrors({ ...wrong, all: 'Please correct the fields above.' })
      setErrors({})
      try {
        const path = '/pet-care/partner/providers'
        const saved = await api(provider ? `${path}/${provider.id}` : path, ownedProviderSchema, { body: checked.data, method: provider ? 'PUT' : 'POST' })
        await onDone(saved.id)
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      }
    })

  const error = (name: string) => (errors[name] ? <Text size="caption" tone="danger">{errors[name]}</Text> : null)
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input
      label={label}
      value={values[name]}
      {...more}
      onChangeText={(next) => {
        setValues((now) => ({ ...now, [name]: name === 'registrationUntil' ? maskDate(next) : next }))
        fail(name, '')
      }}
      {...(errors[name] ? { error: errors[name] } : {})}
    />
  )

  return (
    <Page onBack={onBack} title={provider ? 'Your details' : 'Become a pet care partner'}>
      <Text tone="muted">
        {!provider
          ? 'Tell us about your work with animals. Our team checks it, and then customers can find you.'
          : provider.approvalStatus === 'approved'
            ? 'When you change what you do or the registration, our team looks at it again. Customers do not see you until then.'
            : 'Our team sees your changes when it looks at your registration.'}
      </Text>
      <Choices
        label="What you do"
        onPress={(work) => {
          setDoes((now) => toggled(now, work))
          fail('works', '')
        }}
        options={workOptions}
        value={does}
      />
      {error('works')}
      {field('name', isClinic || does.includes('grooming') ? 'Name of the clinic or salon' : 'Name customers see', { maxLength: 120 })}
      {field('ownerName', 'Owner name', { autoComplete: 'name', maxLength: 80 })}
      {field('phone', 'Phone for customers', { keyboardType: 'phone-pad', maxLength: 10 })}
      {hasPets && <Choices
        label="Animals you work with"
        onPress={(kind) => {
          setAnimals((now) => toggled(now, kind))
          fail('species', '')
        }}
        options={speciesOptions}
        value={animals}
      />}
      {error('species')}

      {isRegistered && (
        <Box>
          <Strong>{isVet ? 'The registered vet' : 'Your licence'}</Strong>
          <Text size="caption" tone="muted">Customers see the name and the number. When the registration ends, they cannot find you until you send the new one.</Text>
          {isVet && field('vetName', 'Name of the vet', { maxLength: 80 })}
          {field('registrationNumber', isVet ? 'Registration number' : 'Licence number', { autoCapitalize: 'characters', maxLength: 40 })}
          {field('registrationUntil', 'Valid until (day/month/year)', { keyboardType: 'number-pad', maxLength: 10, placeholder: 'DD/MM/YYYY' })}
          {isClinic && <Choices label="What you help with" onPress={(concern) => setHelpsWith((now) => toggled(now, concern))} options={concernOptions} value={helpsWith} />}
          {isClinic && field('emergencyPhone', 'Emergency phone. Leave empty if you take none.', { keyboardType: 'phone-pad', maxLength: 10 })}
        </Box>
      )}

      {isTrainer && (
        <Box>
          <Row>
            <Fill>
              <Strong>I have experience with aggressive animals</Strong>
              <Text size="caption" tone="muted">Only then you get requests for them. Send a certificate with your papers.</Text>
            </Fill>
            <Toggle label="Experience with aggressive animals" onChange={setTakesAggressive} value={takesAggressive} />
          </Row>
        </Box>
      )}

      {field('addressLine', 'Building and street', { maxLength: 200 })}
      {field('area', 'Area (optional)', { maxLength: 100 })}
      {field('city', 'City', { maxLength: 80 })}
      {field('state', 'State', { maxLength: 80 })}
      {field('pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 })}
      <Box>
        <Strong>{location ? 'Location saved' : 'Where is it?'}</Strong>
        <Text tone="muted">Be there when you tap this. Customers near this place find you.</Text>
        <Button disabled={busy} label={location ? 'Update location' : 'Use my current location'} onPress={() => void findPlace()} tone="soft" />
        {error('location')}
      </Box>

      {goesOut && <Box>
        <Strong>Visits and fees</Strong>
        {field('homeRadiusKm', mustGoOut ? 'How far you go (km)' : 'How far you go for home visits (km). 0 if you do not.', { keyboardType: 'number-pad', maxLength: 3 })}
        {hasCenter && field('homeFeePaise', 'Extra for coming to the home (₹)', { keyboardType: 'decimal-pad', maxLength: 8 })}
        {hasCenter && field('visitFeePaise', 'Fee you keep when a customer cancels late or the pet cannot be treated (₹)', { keyboardType: 'decimal-pad', maxLength: 8 })}
        {hasCenter && field('capacity', 'Pets you can serve at the same time', { keyboardType: 'number-pad', maxLength: 2 })}
      </Box>}

      {field('languages', 'Languages, with a comma between them (optional)', { maxLength: 200, placeholder: 'Hindi, English' })}
      {field('about', 'About (optional)', { maxLength: 600, multiline: true })}
      {canPickFile && (
        <Box>
          <Row>
            <Thumb icon={PawPrint} image={image && photoUrl(image)} size={64} />
            <Fill>
              <Strong>Photo (optional)</Strong>
              <Text size="caption" tone="muted">Your clinic, salon, home or you with a dog</Text>
            </Fill>
          </Row>
          <Button disabled={busy} label={image ? 'Change the photo' : 'Choose a photo'} onPress={choosePhoto} tone="soft" />
          {error('image')}
        </Box>
      )}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label={provider ? 'Save' : 'Send for approval'} onPress={() => void save()} />
      {children}
    </Page>
  )
}
