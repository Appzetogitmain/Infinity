import { useRef, useState } from 'react'
import type { ComponentProps, RefObject } from 'react'
import { partnerProfileSchema, partnerSignupSchema } from '@shared/contracts/partners'
import type { PartnerProfile, PartnerSignupDto } from '@shared/contracts/partners'
import { StyleSheet, View } from 'react-native'
import type { TextInputInstance } from 'react-native'
import { Mail, MapPin, User as UserIcon } from 'lucide-react-native'
import { api } from '../api'
import { Page } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { Action, Field, Group, Question, SignedIn } from './fields'
import { StepBar } from './StepBar'

type Name = keyof PartnerProfile
/** From top to bottom, as the "next" key of the keyboard goes through them. */
const order: readonly Name[] = ['ownerName', 'email', 'addressLine', 'pincode', 'city', 'state']

type Inputs = RefObject<Partial<Record<Name, TextInputInstance | null>>>

/** A field whose "next" key goes to the one below it. `onLast` is what the key of the last one does. */
function Detail({ name, inputsRef, onLast, ...props }: ComponentProps<typeof Field> & { name: Name; inputsRef: Inputs; onLast: () => void }) {
  const next = order[order.indexOf(name) + 1]
  return (
    <Field
      onSubmitEditing={() => (next ? inputsRef.current[next]?.focus() : onLast())}
      ref={(input) => {
        inputsRef.current[name] = input
      }}
      returnKeyType={next ? 'next' : 'done'}
      submitBehavior={next ? 'submit' : 'blurAndSubmit'}
      {...props}
    />
  )
}

/** Step 1: the details that every partner gives, whatever they sell. The documents come last, in step 3. */
export function DetailsStep({ signup, name, phone, onSaved, onBack, onLogout }: {
  signup: PartnerSignupDto
  name: string
  phone: string
  onSaved: (signup: PartnerSignupDto) => void
  onBack?: (() => void) | undefined
  onLogout: () => void
}) {
  const [values, setValues] = useState<PartnerProfile>(
    signup.profile ?? { addressLine: '', city: '', email: '', ownerName: name, pincode: '', state: '' }
  )
  const [tried, setTried] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, run] = useBusy()
  const inputsRef: Inputs = useRef({})

  // Worked out from what is typed now, so a red mark goes away as soon as the field is corrected.
  const checked = partnerProfileSchema.safeParse(values)
  const errors: Partial<Record<Name, string>> = {}
  if (tried && !checked.success) for (const { path, message } of checked.error.issues) errors[path[0] as Name] ??= message

  const save = () => {
    setTried(true)
    setProblem('')
    if (!checked.success) {
      const wrong = checked.error.issues.map(({ path }) => path[0])
      const first = order.find((field) => wrong.includes(field))
      if (first) inputsRef.current[first]?.focus() // brings it into view
      return
    }
    void run(async () => {
      try {
        onSaved(await api('/partner/signup/profile', partnerSignupSchema, { body: checked.data, method: 'PUT' }))
      } catch (error) {
        setProblem(messageOf(error))
      }
    })
  }

  /** What every field here has in common. */
  const field = (name: Name) => ({
    error: errors[name],
    name,
    onChangeText: (text: string) => setValues((now) => ({ ...now, [name]: text })),
    value: values[name],
  })

  return (
    <Page
      bar={<Action busy={busy} label="Continue" onPress={save} problem={problem || (tried && !checked.success ? 'Correct the fields marked in red.' : '')} />}
      onBack={onBack}
      plain
      title="Your details"
    >
      <StepBar at={1} />
      <Question about="We need this once, whatever you sell.">Who runs the business?</Question>
      <Detail {...field('ownerName')} inputsRef={inputsRef} onLast={save} autoCapitalize="words" autoComplete="name" icon={UserIcon} label="Full name, as on your PAN" maxLength={80} placeholder="Ramesh Kumar Sharma" />
      <Detail {...field('email')} inputsRef={inputsRef} onLast={save} autoCapitalize="none" autoComplete="email" icon={Mail} keyboardType="email-address" label="Email" maxLength={120} optional placeholder="name@example.com" />
      <Group title="Business address">
        <Detail {...field('addressLine')} inputsRef={inputsRef} onLast={save} autoCapitalize="words" icon={MapPin} label="Shop number, building and street" maxLength={200} placeholder="12, Sapna Sangeeta Road" />
        <View style={styles.pair}>
          <View style={styles.half}>
            <Detail {...field('pincode')} inputsRef={inputsRef} onLast={save} autoComplete="postal-code" keyboardType="number-pad" label="Pincode" maxLength={6} placeholder="452001" />
          </View>
          <View style={styles.half}>
            <Detail {...field('city')} inputsRef={inputsRef} onLast={save} autoCapitalize="words" label="City" maxLength={60} placeholder="Indore" />
          </View>
        </View>
        <Detail {...field('state')} inputsRef={inputsRef} onLast={save} autoCapitalize="words" label="State" maxLength={60} placeholder="Madhya Pradesh" />
      </Group>
      <SignedIn onLogout={onLogout} phone={phone} />
    </Page>
  )
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
})
