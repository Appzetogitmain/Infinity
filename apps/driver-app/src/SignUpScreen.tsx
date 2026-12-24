/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import {
  Animated,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useAnimatedValue,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { vehicleArt } from './NightDrive'
import { PhotoTile } from './PhotoTile'
import { apply } from './auth'
import type { Driver } from './auth'
import { documents, vehicleOf, vehicleTypes } from './modules/mobility/vehicles'
import type { DocumentId, VehicleType } from './modules/mobility/vehicles'
import { Problem } from './parts'
import { fromIsoDate, rules, toIsoDate } from './rules'
import { Appear, Button, Card, Field, Header, Icon, Label, color } from './ui'
import { useAction } from './useLoad'

const empty = { name: '', licence: '', licenceExpiry: '', plate: '', model: '', insuranceExpiry: '' }
type FieldName = keyof typeof empty

const ruleOf = {
  name: rules.name,
  licence: rules.licence,
  licenceExpiry: rules.expiry,
  plate: rules.plate,
  model: rules.model,
  insuranceExpiry: rules.expiry,
}

// TODO: core/media cannot store files yet. Until it can, our team checks the papers in person.
const canSendPhotos = false as boolean

const allSteps: { title: string; subtitle: string; fields: FieldName[] }[] = [
  {
    title: 'About you',
    subtitle: 'As written on your driving licence',
    fields: ['name', 'licence', 'licenceExpiry'],
  },
  {
    title: 'Your vehicle',
    subtitle: 'What will you drive?',
    fields: ['plate', 'model', 'insuranceExpiry'],
  },
  { title: 'Your documents', subtitle: 'Our team checks these before your first trip', fields: [] },
]
const steps = canSendPhotos ? allSteps : allSteps.slice(0, 2)

/** Details, vehicle and document photos of a new driver, or of one who was refused and tries again. */
export function SignUpScreen({
  driver,
  onApplied,
  onLeave,
}: {
  driver: Driver | null
  onApplied: (driver: Driver) => void
  onLeave: () => void
}) {
  const insets = useSafeAreaInsets()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(
    driver
      ? {
          insuranceExpiry: fromIsoDate(driver.insuranceUntil),
          licence: driver.licenceNumber,
          licenceExpiry: fromIsoDate(driver.licenceUntil),
          model: driver.vehicleModel,
          name: driver.name,
          plate: driver.vehicleNumber,
        }
      : empty
  )
  const [type, setType] = useState<VehicleType | undefined>(driver ? vehicleOf(driver.vehicleType).id : undefined)
  const { busy, error, run } = useAction()
  const [photos, setPhotos] = useState<Partial<Record<DocumentId, string>>>({})
  const [checked, setChecked] = useState(false) // shows what is missing after a tap on the button

  const { title, subtitle, fields } = steps[step]!
  const complete =
    fields.every((field) => ruleOf[field].error(form[field]) === '') &&
    (step !== 1 || type !== undefined) &&
    (step !== 2 || documents.every(({ id }) => photos[id]))

  const goTo = (next: number) => {
    setStep(next)
    setChecked(false)
  }

  const next = () => {
    if (!complete) return setChecked(true)
    if (step < steps.length - 1) return goTo(step + 1)
    void run(async () =>
      onApplied(
        await apply({
          insuranceUntil: toIsoDate(form.insuranceExpiry),
          licenceNumber: form.licence,
          licenceUntil: toIsoDate(form.licenceExpiry),
          name: form.name,
          vehicleModel: form.model,
          vehicleNumber: form.plate,
          vehicleType: vehicleTypes.find(({ id }) => id === type)?.server,
        })
      )
    )
  }

  const input = (
    field: FieldName,
    props: Omit<ComponentProps<typeof Field>, 'error' | 'onChangeText' | 'valid' | 'value'>
  ) => {
    const wrong = ruleOf[field].error(form[field])
    return (
      <Field
        {...props}
        error={(checked && wrong) || undefined}
        onChangeText={(text) => setForm({ ...form, [field]: ruleOf[field].clean(text) })}
        valid={wrong === ''}
        value={form[field]}
      />
    )
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.page}>
      <Header onBack={step === 0 ? onLeave : () => goTo(step - 1)} subtitle={subtitle} title={title}>
        <View
          accessibilityLabel={`Step ${step + 1} of ${steps.length}`}
          accessible
          style={styles.progress}
        >
          {steps.map(({ title: name }, i) => (
            <View key={name} style={[styles.bar, i <= step && styles.barDone]} />
          ))}
        </View>
      </Header>
      <ScrollView
        contentContainerStyle={styles.content}
        key={step} // each step starts at the top
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Appear>
          {step === 0 && (
            <Card>
              {input('name', {
                autoCapitalize: 'words',
                autoComplete: 'name',
                icon: require('./images/person.png'),
                label: 'Full name',
                placeholder: 'Your name',
              })}
              {input('licence', {
                autoCapitalize: 'characters',
                autoCorrect: false,
                icon: require('./images/wallet.png'),
                label: 'Driving licence number',
                placeholder: 'Like MP0920160048123',
              })}
              {input('licenceExpiry', {
                icon: require('./images/calendar.png'),
                keyboardType: 'number-pad',
                label: 'Licence valid until',
                placeholder: 'DD/MM/YYYY',
              })}
            </Card>
          )}
          {step === 1 && (
            <View style={styles.stack}>
              <View accessibilityRole="radiogroup" style={styles.vehicles}>
                {vehicleTypes.map(({ id, label }) => (
                  <VehicleChoice
                    chosen={type === id}
                    key={id}
                    label={label}
                    missing={checked && !type}
                    onPress={() => setType(id)}
                    source={vehicleArt[id]}
                  />
                ))}
              </View>
              {checked && !type && <Label style={styles.error}>Choose your vehicle type</Label>}
              <Card>
                {input('plate', {
                  autoCapitalize: 'characters',
                  autoCorrect: false,
                  icon: require('./images/wallet.png'),
                  label: 'Vehicle number',
                  placeholder: 'Like MP09CZ4412',
                })}
                {input('model', {
                  icon: require('./images/car.png'),
                  label: 'Make and model',
                  placeholder: 'Like Maruti WagonR',
                })}
                {input('insuranceExpiry', {
                  icon: require('./images/calendar.png'),
                  keyboardType: 'number-pad',
                  label: 'Insurance valid until',
                  placeholder: 'DD/MM/YYYY',
                })}
              </Card>
            </View>
          )}
          {step === 2 && (
            <View style={styles.stack}>
              <View style={styles.photos}>
                {documents.map(({ id, label }) => (
                  <PhotoTile
                    key={id}
                    label={label}
                    missing={checked && !photos[id]}
                    onChange={(uri) => setPhotos((all) => ({ ...all, [id]: uri }))}
                    uri={photos[id]}
                  />
                ))}
              </View>
              {checked && !complete && (
                <Label style={styles.error}>Add every photo to continue</Label>
              )}
            </View>
          )}
        </Appear>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
        <Problem text={error} />
        <Button busy={busy} label={step === steps.length - 1 ? 'Send for approval' : 'Continue'} onPress={next} />
      </View>
    </KeyboardAvoidingView>
  )
}

/** The vehicle rolls forward when it is chosen. */
function VehicleChoice({
  chosen,
  label,
  missing,
  source,
  onPress,
}: {
  chosen: boolean
  label: string
  missing: boolean
  source: number
  onPress: () => void
}) {
  const roll = useAnimatedValue(0)
  useEffect(() => {
    Animated.spring(roll, {
      friction: 5,
      tension: 70,
      toValue: chosen ? 1 : 0,
      useNativeDriver: true,
    }).start()
  }, [chosen, roll])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      onPress={onPress}
      style={[styles.vehicle, missing && styles.vehicleMissing, chosen && styles.vehicleChosen]}
    >
      <Animated.Image
        resizeMode="contain"
        source={source}
        style={[
          styles.vehicleArt,
          {
            transform: [
              { translateX: roll.interpolate({ inputRange: [0, 1], outputRange: [-3, 3] }) },
              { scale: roll.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.08] }) },
            ],
          },
        ]}
      />
      <Label style={[styles.vehicleLabel, chosen && styles.vehicleLabelChosen]}>{label}</Label>
      {chosen && (
        <View style={styles.vehicleTick}>
          <Icon size={12} source={require('./images/check.png')} tint={color.text} />
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: color.page, flex: 1 },
  progress: { flexDirection: 'row', gap: 7, marginTop: 18 },
  bar: { backgroundColor: '#FFFFFF38', borderRadius: 3, flex: 1, height: 5 },
  barDone: { backgroundColor: color.yellow },
  content: { padding: 16, paddingBottom: 28 },
  stack: { gap: 14 },
  error: { color: color.error, fontSize: 13.5, fontWeight: '600' },
  footer: {
    backgroundColor: color.white,
    gap: 10,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    boxShadow: '0px -4px 18px #3D300014',
    paddingHorizontal: 20,
    paddingTop: 14,
  },

  vehicles: { flexDirection: 'row', gap: 10 },
  vehicle: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.white,
    borderRadius: 20,
    borderWidth: 2,
    boxShadow: '0px 6px 18px #3D300014',
    flex: 1,
    gap: 8,
    paddingBottom: 12,
    paddingTop: 16,
  },
  vehicleMissing: { borderColor: color.error },
  vehicleChosen: { backgroundColor: color.night, borderColor: color.yellow },
  vehicleArt: { height: 66, width: '78%' },
  vehicleLabel: { color: color.text, fontSize: 14.5, fontWeight: '700' },
  vehicleLabelChosen: { color: color.white },
  vehicleTick: {
    alignItems: 'center',
    backgroundColor: color.yellow,
    borderRadius: 10,
    height: 20,
    justifyContent: 'center',
    position: 'absolute',
    right: 7,
    top: 7,
    width: 20,
  },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
})
