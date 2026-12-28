import { Fragment, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import {
  applicationInputSchema,
  partnerSignupSchema,
  serviceNames,
  serviceOffers,
} from '@shared/contracts/partners'
import type { ApplicationInput, DocumentRule, PartnerDocumentDto, PartnerService, PartnerSignupDto } from '@shared/contracts/partners'
import { Send } from 'lucide-react-native'
import { api } from '../api'
import { Button, Choices, Heading, Input, Page, Text, useNow } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { papersNeeded, stillNeeded, todayInIndia } from './model'
import { PaperSheet, Papers } from './Papers'
import { StepBar } from './StepBar'

type Errors = Partial<Record<'businessName' | 'offers' | 'about', string>>

/** Step 3: what each chosen service needs, then every document. One tap sends it all for approval. */
export function ApplyStep({ signup, services, onDocument, onChanged, onSent, onBack }: {
  signup: PartnerSignupDto
  services: readonly PartnerService[]
  onDocument: (document: PartnerDocumentDto) => void
  /** The server's answer after each service is saved or sent. */
  onChanged: (signup: PartnerSignupDto) => void
  onSent: () => void
  onBack: () => void
}) {
  const [forms, setForms] = useState<Partial<Record<PartnerService, ApplicationInput>>>(() => {
    const before = signup.applications[0]?.businessName ?? ''
    return Object.fromEntries(
      services.map((service) => {
        const found = signup.applications.find((one) => one.service === service)
        return [service, { about: found?.about ?? '', businessName: found?.businessName ?? before, offers: found?.offers ?? [] }]
      })
    )
  })
  const [tried, setTried] = useState(false)
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState<DocumentRule>()
  const [busy, run] = useBusy()
  const today = todayInIndia(useNow(60_000))

  const needed = papersNeeded(signup.lists, services)

  const set = (service: PartnerService, changes: Partial<ApplicationInput>) =>
    setForms((now) => ({ ...now, [service]: { ...now[service]!, ...changes } }))

  // Worked out from what is typed and added now, so a red mark goes away as soon as it is corrected.
  const wrong: Partial<Record<PartnerService, Errors>> = {}
  for (const service of services) {
    const form = forms[service]!
    const checked = applicationInputSchema.safeParse(form)
    const found: Errors = {}
    for (const { path, message } of checked.success ? [] : checked.error.issues) found[path[0] as keyof Errors] ??= message
    if (serviceOffers[service] && form.offers.length === 0) found.offers = 'Choose at least one.'
    if (Object.keys(found).length) wrong[service] = found
  }
  const missing = stillNeeded(needed, signup.documents, today).map(({ rule }) => rule.key)
  const hasWrongField = Object.keys(wrong).length > 0
  const errors = tried ? wrong : {}
  const toCorrect = !tried
    ? ''
    : missing.length
      ? `Add the ${missing.length === 1 ? 'document' : `${missing.length} documents`} marked in red${hasWrongField ? ', and correct the fields.' : '.'}`
      : hasWrongField
        ? 'Some fields need a correction. They are marked in red.'
        : ''

  const send = () => {
    setTried(true)
    setProblem('')
    if (hasWrongField || missing.length) return
    void run(async () => {
      try {
        for (const service of services) {
          // Sent already by a try that stopped at a later service.
          const status = signup.applications.find((one) => one.service === service)?.status
          if (status === 'pending' || status === 'approved') continue
          const path = `/partner/signup/services/${service}`
          const saved = await api(path, partnerSignupSchema, { body: forms[service]!, method: 'PUT' })
          onChanged(saved)
          onChanged(await api(`${path}/submit`, partnerSignupSchema, { method: 'POST' }))
        }
        onSent()
      } catch (error) {
        const fields = error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {}) : []
        setProblem(fields.length ? fields.join(' ') : messageOf(error))
      }
    })
  }

  return (
    <Page
      onBack={busy ? undefined : onBack}
      overlay={
        sending && (
          <PaperSheet
            key={sending.key}
            onClose={() => setSending(undefined)}
            onSent={(document) => {
              onDocument(document)
              setSending(undefined)
            }}
            rule={sending}
            sent={signup.documents.find((one) => one.key === sending.key)}
          />
        )
      }
      plain
      title="Business and documents"
    >
      <StepBar at={3} />
      {services.map((service) => {
        const offers = serviceOffers[service]
        const form = forms[service]!
        return (
          <Fragment key={service}>
            <Heading>{serviceNames[service]}</Heading>
            <Input error={errors[service]?.businessName} label="Business name" maxLength={80} onChangeText={(businessName) => set(service, { businessName })} placeholder="Enter your business name" value={form.businessName} />
            {offers ? (
              <>
                <Choices
                  label="What do you offer? Choose all that fit"
                  onPress={(offer) => set(service, { offers: form.offers.includes(offer) ? form.offers.filter((one) => one !== offer) : [...form.offers, offer] })}
                  options={offers.map((offer) => [offer, offer] as const)}
                  value={form.offers}
                />
                {errors[service]?.offers ? <Text size="caption" tone="danger">{errors[service].offers}</Text> : null}
                <Input error={errors[service]?.about} label="Experience, team or anything else (optional)" maxLength={500} multiline onChangeText={(about) => set(service, { about })} placeholder="Enter your experience or team size" value={form.about} />
              </>
            ) : (
              <Text size="caption" tone="muted">
                You add your {service === 'restaurant' ? 'restaurant address and menu' : 'store address and products'} after approval.
              </Text>
            )}
          </Fragment>
        )
      })}
      <Heading>Your documents</Heading>
      <Text size="caption" tone="muted">Only our team can see them. Take clear photos with nothing cut off.</Text>
      <Papers asked={needed} documents={signup.documents} marked={tried ? missing : []} onSend={setSending} />
      {toCorrect !== '' && <Text tone="danger">{toCorrect}</Text>}
      {problem !== '' && <Text tone="danger">{problem}</Text>}
      <Button busy={busy} icon={Send} label="Send for approval" onPress={send} />
    </Page>
  )
}
