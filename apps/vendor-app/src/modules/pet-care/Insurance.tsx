import { useCallback, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { speciesNames } from '@shared/contracts/pet-care'
import type { Species } from '@shared/contracts/pet-care'
import { coverPageSchema, coverSchema, isOpenLead, leadNumber, partnerLeadSchema } from '@shared/contracts/pet-care/insurance'
import type { Cover, CoverPage, CoverState, LeadState, PartnerLead } from '@shared/contracts/pet-care/insurance'
import { FileText, Phone, ShieldCheck } from 'lucide-react-native'
import { Linking } from 'react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Loading, MenuRow, Page, Row, Sheet, Strong, Tag, Text, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { useRoutes } from './features'
import type { PartnerFeatureProps } from './features'
import { showDay, showTime } from './model'
import { Line } from './parts'
import { whyOf } from './why'

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'
const leadWords: Record<LeadState, { label: string; tone: Tone }> = {
  sent: { label: 'New', tone: 'warning' }, received: { label: 'Received', tone: 'info' }, contacted: { label: 'Contacted', tone: 'info' }, closed: { label: 'Closed', tone: 'neutral' },
  withdrawn: { label: 'Withdrawn', tone: 'danger' },
}
const pageWords: Record<CoverState, { label: string; tone: Tone; about: string }> = {
  waiting: { label: 'Being checked', tone: 'warning', about: 'Our team reads your text. Customers see it once it is approved.' },
  approved: { label: 'Approved', tone: 'success', about: 'Customers see this text.' },
  refused: { label: 'Please change it', tone: 'danger', about: 'Our team did not approve your last text.' },
}
const leadsSchema = z.array(partnerLeadSchema)
const pageSchema = coverPageSchema.nullable()
const needsDeletion = ({ status, partnerDeletedAt }: PartnerLead) => status === 'withdrawn' && !partnerDeletedAt
const titleOf = ({ id, shared }: PartnerLead) => (shared ? `${shared.ownerName || 'A pet owner'}, for ${shared.petName}` : `Lead ${leadNumber(id)}`)

type Route = { name: 'leads' } | { name: 'lead'; id: string } | { name: 'page' }

/** The page customers read, and the people who agreed to a contact. */
export function InsuranceWork({ path, provider, startId, onBack, onChanged }: PartnerFeatureProps) {
  const { page, open, back } = useRoutes<Route>(startId ? { id: startId, name: 'lead' } : { name: 'leads' }, onBack)
  if (page.name === 'lead') return <LeadPage id={page.id} onBack={back} onChanged={onChanged} path={path} />
  if (page.name === 'page') return <TextPage onBack={back} path={path} species={provider.species} />
  return <Leads isAccepting={provider.isAccepting} onBack={back} onOpen={(id) => open({ id, name: 'lead' })} onPage={() => open({ name: 'page' })} path={path} />
}

function Leads({ path, isAccepting, onBack, onOpen, onPage }: { path: string; isAccepting: boolean; onBack: () => void; onOpen: (id: string) => void; onPage: () => void }) {
  const load = useCallback(() => api(`${path}/insurance-leads`, leadsSchema), [path])
  const { data, error, reload } = useLoad(load, 15_000)
  const [show, setShow] = useState<'open' | 'ended'>('open')
  const isNow = (lead: PartnerLead) => isOpenLead(lead.status) || needsDeletion(lead)
  const shown = (data ?? []).filter((lead) => isNow(lead) === (show === 'open'))
  return (
    <Page onBack={onBack} onRefresh={reload} title="Insurance">
      <Box><MenuRow icon={FileText} onPress={onPage} sub="What you cover, and how customers reach you" title="Your page" /></Box>
      {!isAccepting && <Text tone="muted">You take no new work now. Customers see your phone number, but cannot send their details.</Text>}
      <Heading>People to contact</Heading>
      <Choices label="Show" onPress={setShow} options={[['open', 'Open'], ['ended', 'Ended']] as const} value={show} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && shown.length === 0 && <Empty icon={ShieldCheck}>{show === 'open' ? 'Pet owners who agreed to a contact show here.' : 'Closed and deleted leads show here.'}</Empty>}
      {shown.map((lead) => (
        <Box alert={lead.status === 'sent' || needsDeletion(lead)} key={lead.id} onPress={() => onOpen(lead.id)}>
          <Row><Fill><Strong>{titleOf(lead)}</Strong></Fill><Tag {...leadWords[lead.status]} /></Row>
          <Text size="caption" tone="muted">Sent {showTime(lead.createdAt)}</Text>
          {needsDeletion(lead) && <Text tone="danger">The owner withdrew the consent. Delete this lead.</Text>}
        </Box>
      ))}
    </Page>
  )
}

const steps = { sent: ['received', 'I have received it'], received: ['contacted', 'I contacted the owner'], contacted: ['closed', 'Close this lead'] } as const
const sexWords = { male: 'Male', female: 'Female', unknown: 'Not known' } as const

function LeadPage({ path, id, onBack, onChanged }: { path: string; id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const at = `${path}/insurance-leads/${id}`
  const load = useCallback(() => api(at, partnerLeadSchema), [at])
  const { data: lead, error, reload } = useLoad(load, 15_000)
  const say = useSay()
  const [busy, run] = useBusy()
  const [isDeleting, setDeleting] = useState(false)
  const close = useCallback(() => setDeleting(false), [])
  const act = (step: 'status' | 'deleted', body: object = {}) =>
    run(async () => {
      try {
        await api(`${at}/${step}`, partnerLeadSchema, { body, method: 'POST' })
        setDeleting(false)
      } catch (e) {
        say(whyOf(e))
      }
      // Also after a refusal: the owner may have withdrawn meanwhile.
      await Promise.all([reload(), onChanged()])
    })
  if (!lead) return <Page onBack={onBack} title="Lead">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const { status, shared } = lead
  const step = status === 'closed' || status === 'withdrawn' ? undefined : steps[status]
  return (
    <Page
      onBack={onBack}
      onRefresh={reload}
      overlay={isDeleting ? (
        <Sheet onClose={close} title="Is everything deleted?">
          <Text>Confirm only when the name, the phone number and the details of the pet are deleted in all your lists. The owner sees that you did it.</Text>
          <Button busy={busy} label="Yes, it is deleted" onPress={() => void act('deleted')} tone="danger" />
        </Sheet>
      ) : undefined}
      title={`Lead ${leadNumber(id)}`}
    >
      <Box alert={status === 'sent' || needsDeletion(lead)}>
        <Row><Fill><Strong>{titleOf(lead)}</Strong></Fill><Tag {...leadWords[status]} /></Row>
        <Line name="Sent" value={showTime(lead.createdAt)} />
        {lead.withdrawnAt && <Line name="Withdrawn" value={showTime(lead.withdrawnAt)} />}
        {lead.partnerDeletedAt && <Line name="Deleted by you" value={showTime(lead.partnerDeletedAt)} />}
        {shared && <Text size="caption" tone="muted">Keep the number {leadNumber(id)} with your notes. If the owner withdraws, you find the lead only by it.</Text>}
        {step && <Button busy={busy} label={step[1]} onPress={() => void act('status', { status: step[0] })} />}
        {status === 'received' && <Button busy={busy} label="Close this lead" onPress={() => void act('status', { status: 'closed' })} tone="soft" />}
        {needsDeletion(lead) && <Text tone="danger">The owner withdrew the consent. Do not contact them about this request, and delete their details everywhere.</Text>}
        {needsDeletion(lead) && <Button label="I have deleted it" onPress={() => setDeleting(true)} tone="danger" />}
        {!shared && status === 'closed' && <Text>This lead is old, so its details were deleted here.</Text>}
      </Box>
      {shared && (
        <Box>
          <Strong>{shared.ownerName || 'A pet owner'}</Strong>
          <Button icon={Phone} label={`Call ${shared.ownerPhone}`} onPress={() => void Linking.openURL(`tel:+91${shared.ownerPhone}`).catch(() => say('This phone cannot open it.'))} tone="soft" />
          <Line name="Pet" value={shared.petName} />
          <Line name="Animal" value={speciesNames[shared.species]} />
          <Line name="Breed" value={shared.breed || 'Not written'} />
          <Line name="Born" value={shared.birthDate ? showDay(shared.birthDate) : 'Not written'} />
          <Line name="Sex" value={sexWords[shared.sex]} />
        </Box>
      )}
      <Box>
        <Strong>What the owner agreed to</Strong>
        <Text>{lead.consentText}</Text>
      </Box>
    </Page>
  )
}

/* ---------- The text customers read ---------- */

function TextPage({ path, species, onBack }: { path: string; species: readonly Species[]; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/insurance-page`, pageSchema), [path])
  const { data, error, reload } = useLoad(load)
  if (data === undefined) return <Page onBack={onBack} title="Your page">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  return <TextForm key={data?.sentAt ?? 'new'} onBack={onBack} onSaved={reload} page={data} path={path} species={species} />
}

const shownFields = [['covered', 'What is covered'], ['notCovered', 'What is not covered'], ['waitingPeriods', 'Waiting periods'], ['regulatorText', 'Text the regulator asks for']] as const

function TextForm({ path, page, species, onBack, onSaved }: { path: string; page: CoverPage | null; species: readonly Species[]; onBack: () => void; onSaved: () => Promise<void> }) {
  const say = useSay()
  const start = page?.latest
  const [values, setValues] = useState({
    claimsEmail: start?.claimsEmail ?? '', claimsPhone: start?.claimsPhone ?? '', covered: start?.covered ?? '', notCovered: start?.notCovered ?? '', regulatorText: start?.regulatorText ?? '',
    supportPhone: start?.supportPhone ?? '', waitingPeriods: start?.waitingPeriods ?? '', website: start?.website ?? '',
  })
  const [animals, setAnimals] = useState<Species[]>(start?.species ?? [...species])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const problem = (...names: string[]) => names.filter((name) => errors[name]).map((name) => <Text key={name} size="caption" tone="danger">{errors[name]}</Text>)
  const field = (name: keyof typeof values, label: string, more: Partial<Parameters<typeof Input>[0]> = {}) => (
    <Input label={label} value={values[name]} {...more} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: next }))
      setErrors((now) => ({ ...now, [name]: '', all: '' }))
    }} {...(errors[name] ? { error: errors[name] } : {})} />
  )
  // An animal of the last text can be taken off, also when the partner no longer works with it.
  const options = [...new Set([...species, ...(start?.species ?? [])])].map((kind) => [kind, speciesNames[kind]] as const)
  const save = () =>
    run(async () => {
      const checked = coverSchema.safeParse({ ...values, species: animals })
      if (!checked.success) {
        return setErrors({ ...Object.fromEntries([...checked.error.issues].reverse().map(({ path: [key], message }) => [String(key), message])), all: 'Please correct the fields above.' })
      }
      try {
        await api(`${path}/insurance-page`, coverPageSchema, { body: checked.data, method: 'PUT' })
        say('Sent. Our team reads it before customers see it.', 'success')
        await onSaved()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })
  return (
    <Page onBack={onBack} title="Your page">
      {page ? (
        <Box alert={page.status === 'refused'}>
          <Row><Fill><Strong>Your last text</Strong></Fill><Tag label={pageWords[page.status].label} tone={pageWords[page.status].tone} /></Row>
          <Text>{pageWords[page.status].about}</Text>
          {page.refusalReason ? <Text tone="danger">{page.refusalReason}</Text> : null}
          <Text size="caption" tone="muted">Sent {showTime(page.sentAt)}</Text>
        </Box>
      ) : <Text tone="muted">Customers find you after our team has read this text. Write facts about your cover, and no comparison with other companies. Prices are not shown here.</Text>}
      {page?.approved && page.status !== 'approved' && <Current cover={page.approved} />}
      {field('covered', 'What is covered', { maxLength: 1500, multiline: true })}
      {field('notCovered', 'What is not covered', { maxLength: 1500, multiline: true })}
      {field('waitingPeriods', 'Waiting periods', { maxLength: 800, multiline: true })}
      <Choices label="Animals you insure" onPress={(kind) => {
        setAnimals((now) => (now.includes(kind) ? now.filter((one) => one !== kind) : [...now, kind]))
        setErrors((now) => ({ ...now, species: '', all: '' }))
      }} options={options} value={animals} />
      {problem('species')}
      {field('supportPhone', 'Phone for questions', { keyboardType: 'phone-pad', maxLength: 20 })}
      {field('claimsPhone', 'Phone for claims', { keyboardType: 'phone-pad', maxLength: 20 })}
      {field('claimsEmail', 'Email for claims', { autoCapitalize: 'none', keyboardType: 'email-address', maxLength: 120 })}
      <Text size="caption" tone="muted">Give a phone or an email for claims, or both.</Text>
      {field('website', 'Website (optional)', { autoCapitalize: 'none', keyboardType: 'url', maxLength: 300, placeholder: 'https://' })}
      {field('regulatorText', 'Text the regulator asks for', { maxLength: 600, multiline: true })}
      {problem('all')}
      <Button busy={busy} label="Send for a check" onPress={() => void save()} />
    </Page>
  )
}

/** The older text stays public until the new one is approved. */
function Current({ cover }: { cover: Cover }) {
  return (
    <Box>
      <Strong>What customers see now</Strong>
      {shownFields.map(([name, label]) => <Text key={name}>{label}: {cover[name]}</Text>)}
      <Text>Animals: {cover.species.map((kind) => speciesNames[kind]).join(', ')}</Text>
      <Text>Contact: {[cover.supportPhone, cover.claimsPhone, cover.claimsEmail, cover.website].filter(Boolean).join(', ')}</Text>
    </Box>
  )
}
