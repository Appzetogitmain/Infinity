import { useState } from 'react'
import { partnerProfileSchema, partnerSignupSchema } from '@shared/contracts/partners'
import type { PartnerProfile, PartnerSignupDto } from '@shared/contracts/partners'
import { api } from '../api'
import { Button, Heading, Input, Page, Text } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { StepBar } from './StepBar'

const fields = [
  ['ownerName', 'Your full name, as on your PAN', { autoComplete: 'name', maxLength: 80, placeholder: 'Enter your full name' }],
  ['email', 'Email (optional)', { autoCapitalize: 'none', keyboardType: 'email-address', maxLength: 120, placeholder: 'Enter your email' }],
  ['addressLine', 'Shop or office number, building and street', { maxLength: 200, placeholder: 'Enter your shop number and street' }],
  ['city', 'City', { maxLength: 60, placeholder: 'Enter your city' }],
  ['state', 'State', { maxLength: 60, placeholder: 'Enter your state' }],
  ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6, placeholder: 'Enter your 6-digit pincode' }],
] as const
type Name = keyof PartnerProfile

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

  // Worked out from what is typed now, so a red mark goes away as soon as the field is corrected.
  const checked = partnerProfileSchema.safeParse(values)
  const errors: Partial<Record<Name, string>> = {}
  if (tried && !checked.success) for (const { path, message } of checked.error.issues) errors[path[0] as Name] ??= message

  const save = () => {
    setTried(true)
    setProblem('')
    if (!checked.success) return
    void run(async () => {
      try {
        onSaved(await api('/partner/signup/profile', partnerSignupSchema, { body: checked.data, method: 'PUT' }))
      } catch (error) {
        setProblem(messageOf(error))
      }
    })
  }

  return (
    <Page onBack={onBack} plain title="Your details">
      <StepBar at={1} />
      <Text tone="muted">Tell us about yourself. You choose your services next, and add documents at the end.</Text>
      <Heading>About you</Heading>
      {fields.map(([field, label, props]) => (
        <Input error={errors[field]} key={field} label={label} onChangeText={(text) => setValues((now) => ({ ...now, [field]: text }))} value={values[field]} {...props} />
      ))}
      {tried && !checked.success ? <Text tone="danger">Some fields need a correction. They are marked in red.</Text> : null}
      {problem !== '' && <Text tone="danger">{problem}</Text>}
      <Button busy={busy} label="Continue" onPress={save} />
      <Text size="caption" tone="muted">Logged in as +91 {phone}</Text>
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Page>
  )
}
