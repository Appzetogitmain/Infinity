import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { petInputSchema, petSchema, sizeNames, sizes, species, speciesNames } from '@shared/contracts/pet-care'
import type { PetDto, PetInput } from '@shared/contracts/pet-care'
import { api } from '../../api'
import type { User } from '../../auth'
import { messageOf } from '../../kit/useLoad'
import { hasCoat, inForm, maskDate, problemsOf, toDay, toGrams } from './model'
import { Body, Btn, Field, Footer, Header, Photo, Pick, TextLink, Words, icons, k, text } from './parts'
import { canPickPhoto, pickPhoto } from './photo'

const speciesOptions = species.map((id) => [id, speciesNames[id]] as const)
const sizeOptions = sizes.map((id) => [id, sizeNames[id]] as const)
const sexOptions = [['male', 'Male'], ['female', 'Female'], ['unknown', 'Not sure']] as const
const coatOptions = [['none', 'No hair'], ['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']] as const
const temperOptions = [['friendly', 'Friendly'], ['calm', 'Calm'], ['playful', 'Playful'], ['nervous', 'Nervous'], ['aggressive', 'Aggressive']] as const

/** Centimetres as typed: "38.5". Empty is null. Undefined when it is not a length. */
function toCm(typed: string, decimals: 0 | 1) {
  const clean = typed.trim().replace(',', '.')
  if (clean === '') return null
  return (decimals ? /^\d{1,3}(\.\d)?$/ : /^\d{1,3}$/).test(clean) && Number(clean) > 0 ? Number(clean) : undefined
}

/** Adds a pet, or changes one. */
export function PetForm({ pet, user, onBack, onSaved }: { pet: PetDto | undefined; user: User; onBack: () => void; onSaved: (pet: PetDto) => Promise<void> }) {
  const [values, setValues] = useState({
    behaviourNote: pet?.behaviourNote ?? '',
    birthDate: inForm(pet?.birthDate ?? null),
    breed: pet?.breed ?? '',
    length: pet?.lengthCm ? String(pet.lengthCm) : '',
    microchip: pet?.microchip ?? '',
    neck: pet?.neckMm ? String(pet.neckMm / 10) : '',
    name: pet?.name ?? '',
    weight: pet?.weightGrams ? String(pet.weightGrams / 1000) : '',
  })
  const [kind, setKind] = useState<PetInput['species'] | undefined>(pet?.species)
  const [sex, setSex] = useState<PetInput['sex']>(pet?.sex ?? 'unknown')
  const [size, setSize] = useState<PetInput['size'] | undefined>(pet?.size)
  const [coat, setCoat] = useState<PetInput['coat']>(pet?.coat ?? 'short')
  // Never filled in for the owner: a walker or groomer relies on it.
  const [temperament, setTemperament] = useState<PetInput['temperament'] | undefined>(pet?.temperament)
  const [photo, setPhoto] = useState(pet?.photo ?? '')
  /** A new pet needs only a few answers, because it is often added in the middle of a booking. */
  const [isFull, setFull] = useState(pet !== undefined)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'save' | 'photo'>()

  /** A message goes away once its field is changed. */
  const corrected = (...names: string[]) => setErrors((now) => ({ ...now, ...Object.fromEntries(['all', ...names].map((name) => [name, ''])) }))
  const picking = <T,>(name: string, pick: (value: T) => void) => (value: T) => {
    pick(value)
    corrected(name)
  }

  const choosePhoto = async (camera: boolean) => {
    setBusy('photo')
    setErrors((now) => ({ ...now, photo: '' }))
    try {
      const picked = await pickPhoto(camera, user)
      if (picked) setPhoto(picked)
    } catch (e) {
      setErrors((now) => ({ ...now, photo: messageOf(e) }))
    }
    setBusy(undefined)
  }

  const save = async () => {
    const birthDate = toDay(values.birthDate)
    const weightGrams = toGrams(values.weight)
    const neck = toCm(values.neck, 1)
    const lengthCm = toCm(values.length, 0)
    const { behaviourNote, breed, microchip, name } = values
    const checked = petInputSchema.safeParse({
      behaviourNote, birthDate: birthDate || null, breed, coat: kind && !hasCoat(kind) ? 'none' : coat,
      lengthCm: lengthCm ?? null, microchip, name, neckMm: neck ? Math.round(neck * 10) : null, photo, sex, size, species: kind, temperament, weightGrams: weightGrams ?? null,
    })
    const wrong: Record<string, string> = {
      ...(checked.success ? {} : problemsOf(checked.error.issues)),
      ...(kind ? {} : { species: 'Choose what your pet is.' }),
      ...(size ? {} : { size: 'Choose the size.' }),
      ...(temperament ? {} : { temperament: 'Choose how your pet is with strangers.' }),
      ...(birthDate === undefined ? { birthDate: 'Write the date as day/month/year, such as 24/12/2024.' } : {}),
      ...(weightGrams === undefined ? { weight: 'Write the weight in kilograms, such as 12.5.' } : {}),
      ...(neck === undefined || (neck !== null && neck < 2) ? { neck: 'Write the neck in centimetres, such as 38.5.' } : {}),
      ...(lengthCm === undefined ? { length: 'Write the length in whole centimetres, such as 62.' } : {}),
    }
    if (wrong.weightGrams) wrong.weight = wrong.weightGrams
    if (wrong.neckMm && !wrong.neck) wrong.neck = wrong.neckMm
    if (wrong.lengthCm && !wrong.length) wrong.length = wrong.lengthCm
    if (!checked.success || Object.keys(wrong).length) return setErrors({ ...wrong, all: 'Please correct the fields above.' })
    setBusy('save')
    setErrors({})
    try {
      await onSaved(await api(pet ? `/pet-care/pets/${pet.id}` : '/pet-care/pets', petSchema, { body: checked.data, method: pet ? 'PUT' : 'POST' }))
    } catch (e) {
      setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: messageOf(e) })
      setBusy(undefined)
    }
  }
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Field>[0]> = {}) => (
    <Field
      label={label}
      value={values[name]}
      {...more}
      onChangeText={(next) => {
        setValues((now) => ({ ...now, [name]: name === 'birthDate' ? maskDate(next) : next }))
        corrected(name)
      }}
      {...(errors[name] ? { error: errors[name] } : {})}
    />
  )

  return (
    <>
      <Header onBack={onBack} title={pet ? `Change ${pet.name}` : 'Add your pet'} />
      <Body hasFooter>
        {!isFull && <Words>Four short answers, so that the partner can come prepared.</Words>}
        {isFull && canPickPhoto && (
          <View style={styles.photoRow}>
            <Photo icon={icons.paw} style={styles.photo} uri={photo} />
            <View style={styles.photoLinks}>
              {busy === 'photo' ? (
                <Words>Adding the photo…</Words>
              ) : (
                <>
                  <TextLink label="Take a photo" onPress={() => void choosePhoto(true)} />
                  <TextLink label="Choose from the gallery" onPress={() => void choosePhoto(false)} />
                  {photo !== '' && <TextLink label="Remove the photo" onPress={() => setPhoto('')} tint={k.danger} />}
                </>
              )}
              {errors.photo ? <Words style={text.error}>{errors.photo}</Words> : null}
            </View>
          </View>
        )}
        {field('name', 'Name', { autoCapitalize: 'words', maxLength: 60 })}
        <Pick error={errors.species} label="Your pet is a" onPick={picking('species', setKind)} options={speciesOptions} value={kind} />
        {isFull && field('breed', 'Breed (optional)', { autoCapitalize: 'words', maxLength: 60 })}
        {isFull && <Pick label="Sex" onPick={setSex} options={sexOptions} value={sex} />}
        {isFull && field('birthDate', 'Date of birth (optional). About right is fine.', {
          keyboardType: 'number-pad', maxLength: 10, placeholder: 'DD/MM/YYYY',
        })}
        {isFull && field('weight', 'Weight in kg (optional, needed for medicine)', { keyboardType: 'decimal-pad', maxLength: 8, placeholder: '12.5' })}
        {isFull && (
          <View style={styles.measures}>
            <View style={styles.measure}>{field('neck', 'Neck in cm (optional)', { keyboardType: 'decimal-pad', maxLength: 5, placeholder: '38.5' })}</View>
            <View style={styles.measure}>{field('length', 'Length in cm (optional)', { keyboardType: 'number-pad', maxLength: 3, placeholder: '62' })}</View>
          </View>
        )}
        {isFull && <Words style={text.small}>For the right collar and bed. Neck: around it where the collar sits, with two fingers under the tape. Length: from the nose to the start of the tail.</Words>}
        <Pick error={errors.size} label="Size" onPick={picking('size', setSize)} options={sizeOptions} value={size} />
        {isFull && (!kind || hasCoat(kind)) && <Pick label="Coat" onPick={setCoat} options={coatOptions} value={coat} />}
        <Pick error={errors.temperament} label="With strangers" onPick={picking('temperament', setTemperament)} options={temperOptions} value={temperament} />
        {temperament === 'aggressive' && <Words style={styles.warn}>Thank you for saying so. The partner can then come prepared.</Words>}
        {field('behaviourNote', 'Fears and habits (optional)', { maxLength: 500, multiline: true, placeholder: 'Afraid of clippers, pulls towards cats' })}
        {isFull && field('microchip', 'Microchip number (optional)', { keyboardType: 'number-pad', maxLength: 15 })}
        {!isFull && <TextLink label="Add a photo, breed, age and weight (optional)" onPress={() => setFull(true)} />}
      </Body>
      <Footer problem={errors.all ?? ''}>
        <Btn busy={busy === 'save'} disabled={busy === 'photo'} label={pet ? 'Save' : 'Add pet'} onPress={() => void save()} />
      </Footer>
    </>
  )
}

const styles = StyleSheet.create({
  measure: { flex: 1 },
  measures: { flexDirection: 'row', gap: 10 },
  photoRow: { alignItems: 'center', flexDirection: 'row', gap: 16 },
  photo: { borderRadius: 24, height: 96, width: 96 },
  photoLinks: { flex: 1, gap: 12 },
  warn: { color: k.amber },
})
