import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { supportTicketDetailSchema, supportTicketSchema } from '@shared/contracts/support'
import type { SupportStatus, SupportTicketDetailDto } from '@shared/contracts/support'
import { z } from 'zod'
import { api } from '../api'
import { kinds } from '../auth/kinds'
import { Box, Button, Card, Choices, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Strong, Tag, Text } from '../ui'
import { messageOf, useBusy, useLoad } from '../useLoad'
import { formSchema, services, toRequest, TOPIC } from './model'
import type { ApplyBusiness, Field, Form } from './model'

/** How often the open page asks for an answer. */
const REFRESH_MS = 30_000
const listSchema = z.array(supportTicketSchema)
const statuses: Record<SupportStatus, readonly [string, 'info' | 'warning' | 'success' | 'neutral']> = {
  closed: ['Closed', 'neutral'],
  in_progress: ['Being checked', 'warning'],
  open: ['Sent', 'info'],
  resolved: ['Answered', 'success'],
}

/**
 * Registration for a business whose module is not built yet. It goes to the admins as a support request with the
 * topic "Partner registration" (the page "Vendors" of the admin panel), and their answer shows here.
 */
export function Apply({ business, user, onChangeType, onLogout }: {
  business: ApplyBusiness
  user: { phone: string; name: string }
  onChangeType: () => void
  onLogout: () => void
}) {
  /** The newest registration of this partner for this business, or null. */
  const load = useCallback(async () => {
    const mine = await api(`/support/tickets?module=${business}&kind=enquiry`, listSchema)
    const [latest] = mine.filter(({ topic }) => topic === TOPIC).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return latest ? api(`/support/tickets/${latest.id}`, supportTicketDetailSchema) : null
  }, [business])
  const { data: sent, error, reload, change } = useLoad(load, REFRESH_MS, `apply.${business}`)
  const [isAgain, setIsAgain] = useState(false)
  const title = kinds[business].name

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      <Link label="Choose another business" onPress={onChangeType} />
      <Button label="Log out" onPress={onLogout} tone="soft" />
    </Box>
  )

  if (sent === undefined) {
    return (
      <Page title={title}>
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {account}
      </Page>
    )
  }
  if (!sent || isAgain) {
    return (
      <Register
        business={business}
        onBack={sent ? () => setIsAgain(false) : undefined}
        onSent={(ticket) => {
          change(() => ticket)
          setIsAgain(false)
        }}
        user={user}
      >
        {account}
      </Register>
    )
  }
  const [status, tone] = statuses[sent.status]
  const answers = sent.messages.filter(({ authorKind }) => authorKind === 'staff').reverse()
  return (
    <Page onRefresh={reload} title={title}>
      <Box>
        <Row>
          <Fill>
            <Strong>{sent.subject.replace(`${TOPIC}: `, '')}</Strong>
            <Text size="caption" tone="muted">Registration {sent.number}</Text>
          </Fill>
          <Tag label={status} tone={tone} />
        </Row>
        <Text>We have your details. Our team checks them and answers here, or calls you on +91 {user.phone}.</Text>
        <Text tone="muted">{kinds[business].business} is not open in the app yet, so there are no orders or bookings to manage today.</Text>
      </Box>
      {error ? <Text size="caption" tone="danger">{error}</Text> : null}
      {answers.length > 0 && <Heading>Answers from our team</Heading>}
      {answers.map(({ id, body }) => (
        <Box key={id}>
          <Text>{body}</Text>
        </Box>
      ))}
      <Card title="What you sent">
        <Text>{sent.messages[0]?.body ?? ''}</Text>
      </Card>
      {(sent.status === 'resolved' || sent.status === 'closed') && <Button label="Register again" onPress={() => setIsAgain(true)} tone="soft" />}
      {account}
    </Page>
  )
}

const fields = [
  ['Your business', [
    ['name', 'Business name', { maxLength: 80 }],
    ['owner', 'Your name', { autoComplete: 'name', maxLength: 80 }],
  ]],
  ['Address', [
    ['address', 'Building, street and area', { maxLength: 200 }],
    ['city', 'City', { maxLength: 60 }],
    ['pincode', 'Pincode', { keyboardType: 'number-pad', maxLength: 6 }],
  ]],
  ['More', [
    ['gst', 'GST number (optional)', { autoCapitalize: 'characters', maxLength: 15 }],
    ['about', 'Experience, team or anything else (optional)', { maxLength: 500, multiline: true }],
  ]],
] as const

function Register({ business, user, onSent, onBack, children }: {
  business: ApplyBusiness
  user: { phone: string; name: string }
  onSent: (ticket: SupportTicketDetailDto) => void
  onBack?: (() => void) | undefined
  children: ReactNode
}) {
  const [form, setForm] = useState<Form>({ about: '', address: '', city: '', gst: '', name: '', owner: user.name, pincode: '', services: [] })
  const [errors, setErrors] = useState<Partial<Record<Field | 'all', string>>>({})
  const [busy, run] = useBusy()
  const set = (changes: Partial<Form>) => setForm((now) => ({ ...now, ...changes }))

  const send = () => {
    const checked = formSchema.safeParse(form)
    if (!checked.success) {
      const wrong: typeof errors = { all: 'Some fields need a correction. They are marked in red.' }
      for (const { path, message } of checked.error.issues) wrong[path[0] as Field] ??= message
      return setErrors(wrong)
    }
    setErrors({})
    void run(async () => {
      try {
        onSent(await api('/support/tickets', supportTicketDetailSchema, { body: toRequest(business, checked.data, user.phone), method: 'POST' }))
      } catch (e) {
        setErrors({ all: messageOf(e) })
      }
    })
  }

  return (
    <Page onBack={onBack} title={`Register: ${kinds[business].business}`}>
      <Text size="caption" tone="muted">Our team checks these details and calls you on +91 {user.phone}.</Text>
      {fields.map(([title, inputs]) => (
        <Card key={title} title={title}>
          {inputs.map(([name, label, props]) => (
            <Input error={errors[name]} key={name} label={label} onChangeText={(text) => set({ [name]: text })} value={form[name]} {...props} />
          ))}
          {title === 'Your business' && (
            <>
              <Choices
                label="What do you offer? Choose all that fit"
                onPress={(id) => set({ services: form.services.includes(id) ? form.services.filter((one) => one !== id) : [...form.services, id] })}
                options={services[business].map((name) => [name as string, name as string] as const)}
                value={form.services}
              />
              {errors.services ? <Text size="caption" tone="danger">{errors.services}</Text> : null}
            </>
          )}
        </Card>
      ))}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Send registration" onPress={send} />
      {children}
    </Page>
  )
}
