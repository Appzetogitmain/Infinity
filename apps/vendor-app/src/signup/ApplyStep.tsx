import { useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import {
  applicationInputSchema,
  partnerSignupSchema,
  serviceNames,
  serviceOffers,
} from '@shared/contracts/partners'
import type { ApplicationInput, DocumentRule, PartnerDocumentDto, PartnerService, PartnerSignupDto } from '@shared/contracts/partners'
import { Store } from 'lucide-react-native'
import { Image, StyleSheet, Text as NativeText, View } from 'react-native'
import { api } from '../api'
import { kinds } from '../auth/kinds'
import { colors, fs } from '../theme'
import { Page, useNow } from '../ui'
import { messageOf, useBusy } from '../useLoad'
import { Action, Field, Group, Question, Ticks } from './fields'
import { papersNeeded, stillNeeded, todayInIndia } from './model'
import { PaperSheet, Papers } from './Papers'
import { pictures } from './pictures'
import { StepBar } from './StepBar'

type Errors = Partial<Record<'businessName' | 'offers' | 'about', string>>

/**
 * Step 3: a page for each chosen service, then one with every document. One tap there sends it all for approval.
 * `page` counts from 0. What was typed stays while the partner moves between the pages.
 */
export function ApplyStep({ signup, services, page, onPage, onDocument, onChanged, onSent, onBack }: {
  signup: PartnerSignupDto
  services: readonly PartnerService[]
  page: number
  onPage: (page: number) => void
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
  /** The pages whose button was tapped: only these show what is wrong. */
  const [tried, setTried] = useState<readonly number[]>([])
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState<DocumentRule>()
  const [busy, run] = useBusy()
  const today = todayInIndia(useNow(60_000))

  const isTried = tried.includes(page)
  const service = services[page]
  const title = services.length > 1 && service ? `Business ${page + 1} of ${services.length}` : service ? 'Your business' : 'Documents'

  if (service) {
    const form = forms[service]!
    const offers = serviceOffers[service]
    const words = kinds[service]
    const set = (changes: Partial<ApplicationInput>) => setForms((now) => ({ ...now, [service]: { ...now[service]!, ...changes } }))
    const toggle = (offer: string) =>
      setForms((now) => {
        const before = now[service]!
        return { ...now, [service]: { ...before, offers: before.offers.includes(offer) ? before.offers.filter((one) => one !== offer) : [...before.offers, offer] } }
      })
    // Worked out from what is typed now, so a red mark goes away as soon as it is corrected.
    const checked = applicationInputSchema.safeParse(form)
    const wrong: Errors = {}
    for (const { path, message } of checked.success ? [] : checked.error.issues) wrong[path[0] as keyof Errors] ??= message
    if (offers && form.offers.length === 0) wrong.offers = 'Choose at least one.'
    const isWrong = Object.keys(wrong).length > 0
    const errors = isTried ? wrong : {}
    const next = () => {
      setTried((now) => [...now, page])
      if (!isWrong) onPage(page + 1)
    }
    return (
      <Page
        bar={<Action label="Continue" onPress={next} problem={isTried && isWrong ? 'Correct what is marked in red.' : ''} />}
        key={service}
        onBack={onBack}
        plain
        title={title}
      >
        <StepBar at={3} />
        <View style={styles.banner}>
          <Image resizeMode="cover" source={pictures[service].wide} style={styles.picture} />
          <View style={styles.bannerWords}>
            <NativeText accessibilityRole="header" maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.name}>{serviceNames[service]}</NativeText>
            <NativeText maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.examples}>{words.examples}</NativeText>
          </View>
        </View>
        <Field
          autoCapitalize="words"
          error={errors.businessName}
          icon={Store}
          label={words.nameLabel}
          maxLength={80}
          onChangeText={(businessName) => set({ businessName })}
          placeholder={words.nameExample}
          value={form.businessName}
        />
        {offers ? (
          <>
            <Ticks
              error={errors.offers}
              label="What do you offer? Choose all that fit"
              onPress={toggle}
              options={offers}
              value={form.offers}
            />
            <Field error={errors.about} label="About your business" maxLength={500} multiline onChangeText={(about) => set({ about })} optional placeholder={words.about} value={form.about} />
          </>
        ) : (
          <NativeText style={styles.later}>
            You add your {service === 'restaurant' ? 'restaurant address and menu' : 'store address and products'} after approval.
          </NativeText>
        )}
      </Page>
    )
  }

  const needed = papersNeeded(signup.lists, services)
  const missing = stillNeeded(needed, signup.documents, today).map(({ rule }) => rule.key)
  const send = () => {
    setTried((now) => [...now, page])
    setProblem('')
    if (missing.length) return
    void run(async () => {
      try {
        for (const one of services) {
          // Sent already by a try that stopped at a later service.
          const status = signup.applications.find((application) => application.service === one)?.status
          if (status === 'pending' || status === 'approved') continue
          const path = `/partner/signup/services/${one}`
          const saved = await api(path, partnerSignupSchema, { body: forms[one]!, method: 'PUT' })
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
  const toAdd = isTried && missing.length ? `Add the ${missing.length === 1 ? 'document' : `${missing.length} documents`} marked in red.` : ''
  const common = needed.filter((one) => one.services.length === 0)
  const special = needed.filter((one) => one.services.length > 0)
  const list = { documents: signup.documents, marked: isTried ? missing : [], onSend: setSending }

  return (
    <Page
      bar={<Action busy={busy} label={busy ? 'Sending' : 'Send for approval'} onPress={send} problem={problem || toAdd} />}
      key="documents"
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
      title={title}
    >
      <StepBar at={3} />
      <Question about="Only our team sees them. Take clear photos with nothing cut off.">Add your documents</Question>
      {common.length > 0 && (
        <Group title="About you">
          <Papers asked={common} {...list} />
        </Group>
      )}
      {special.length > 0 && (
        <Group title={services.length === 1 ? `For ${serviceNames[services[0]!]}` : 'For your services'}>
          <Papers asked={special} showServices={services.length > 1} {...list} />
        </Group>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  banner: { borderRadius: 20, justifyContent: 'center', marginTop: 4, minHeight: 124, overflow: 'hidden' },
  picture: { height: '100%', left: 0, position: 'absolute', top: 0, width: '100%' },
  bannerWords: { gap: 3, paddingHorizontal: 18, paddingVertical: 16, width: '58%' }, // the picture is empty there
  name: { color: colors.text, fontSize: 20, fontWeight: '800', lineHeight: 25 },
  examples: { color: '#334155', fontSize: fs.body, lineHeight: 18 },
  later: { color: colors.textSecondary, fontSize: fs.card, lineHeight: 20 },
})
