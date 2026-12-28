import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { speciesNames } from '@shared/contracts/pet-care'
import type { PetDto } from '@shared/contracts/pet-care'
import { insurerSchema, isOpenLead, leadNumber, referralPreviewSchema, referralSchema, sendReferralSchema } from '@shared/contracts/pet-care/insurance'
import type { InsurerDto, ReferralDto, ReferralPreview } from '@shared/contracts/pet-care/insurance'
import { z } from 'zod'
import { api } from '../../api'
import { Stack, usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { Cover } from './Cover'
import type { FeatureProps } from './features'
import { Contacts, Shared, leadWords } from './InsuranceParts'
import { showDay, showTime, today } from './model'
import { Body, Btn, Check, Failed, Footer, Header, Line, Loading, Notice, Photo, Pick, Press, SectionHead, Sheet, StatusPill, TextLink, Words, box, icons, text } from './parts'
import { whyOf } from './why'

const referralsSchema = z.array(referralSchema)
const fetchReferrals = () => api('/pet-care/insurance-referrals', referralsSchema)
const insurersSchema = z.array(insurerSchema)
const fetchInsurers = () => api('/pet-care/insurance-partners', insurersSchema)

type Route = { name: 'insurers' } | { name: 'insurer'; id: string } | { name: 'ask'; id: string } | { name: 'referral'; id: string }

/** Information about cover, and a contact the owner agrees to. Nothing is sold, compared or paid here. */
export function InsurancePages({ pets, pet, onPetId, onAddPet, startId, onBack, onChanged }: FeatureProps) {
  const { pages, open, back, home, reset } = usePages<Route>()
  const referrals = useLoad(fetchReferrals, 30_000)
  const refresh = () => Promise.all([referrals.reload(), onChanged()])
  return (
    <Stack
      back={back}
      first={() => startId ? <Referral id={startId} onBack={onBack} onChanged={refresh} /> : (
        <About onBack={onBack} onInsurers={() => open({ name: 'insurers' })} onOpen={(id) => open({ id, name: 'referral' })} referrals={referrals} />
      )}
      onClose={onBack}
      pages={pages}
      show={(page) => (
        <View style={box.page}>
          {page.name === 'insurers' ? <Insurers onBack={back} onOpen={(id) => open({ id, name: 'insurer' })} />
          : page.name === 'insurer' ? <Insurer id={page.id} onAsk={() => open({ id: page.id, name: 'ask' })} onBack={back} />
          : page.name === 'referral' ? <Referral id={page.id} onBack={back} onChanged={refresh} />
          : (
            <Ask
              id={page.id}
              onAddPet={() => {
                // The back button of the phone belongs to these pages while one is open.
                home()
                onAddPet()
              }}
              onBack={back}
              onDone={async (id) => {
                await refresh()
                reset({ id, name: 'referral' })
              }}
              onOpen={(id) => reset({ id, name: 'referral' })}
              onPetId={onPetId}
              pet={pet ?? pets[0]}
              pets={pets}
            />
          )}
        </View>
      )}
    />
  )
}

/* ---------- First page ---------- */

/** General words, the same for every company. Each partner says itself what its own cover has. */
const basics = [
  ['What it often helps with', 'Treatment after an accident, illness, and operations at a vet. Some policies also cover damage your pet causes to others.'],
  ['What is often not covered', 'Illness your pet had before, vaccinations, routine checks and grooming.'],
  ['Waiting period', 'Cover for illness often starts some weeks after the policy begins.'],
  ['Good to ask', 'Up to which age can a pet join? How much of each bill do you pay yourself? Which vets can you go to? Which papers does a claim need?'],
] as const

function About({ referrals: { data, error, reload }, onBack, onInsurers, onOpen }: {
  referrals: { data: ReferralDto[] | undefined; error: string | undefined; reload: () => Promise<void> }; onBack: () => void; onInsurers: () => void; onOpen: (id: string) => void
}) {
  return (
    <>
      <Header onBack={onBack} title="Pet insurance" />
      <Body>
        <Cover about="It can pay a part of the costs when your pet is ill or hurt" picture="insurance" title="Be ready for bad days" />
        <Words>This page explains it in general. It is not advice, and every policy is different.</Words>
        {basics.map(([title, body]) => (
          <View key={title} style={box.card}>
            <Words style={text.strong}>{title}</Words>
            <Words>{body}</Words>
          </View>
        ))}
        <Btn label="See insurance companies" onPress={onInsurers} />
        <Words style={text.small}>Infinity does not sell insurance and takes no money for it here. A company calls you only if you ask for it.</Words>
        {!data && error ? <Failed error={error} onRetry={() => void reload()} /> : null}
        {data && data.length > 0 && <SectionHead title="Your requests" />}
        {data?.map((one) => (
          <Press accessibilityLabel={`${one.partner.name} for ${one.pet.name}, ${leadWords[one.status].label}`} key={one.id} onPress={() => onOpen(one.id)} style={box.card}>
            <View style={box.between}>
              <Words style={[text.strong, box.fill]}>{one.partner.name}</Words>
              <StatusPill {...leadWords[one.status]} />
            </View>
            <Words>For {one.pet.name}, sent on {showDay(today(new Date(one.createdAt)))}</Words>
          </Press>
        ))}
      </Body>
    </>
  )
}

/* ---------- Companies ---------- */

const speciesWords = (cover: InsurerDto['cover']) => cover.species.map((kind) => speciesNames[kind]).join(', ')

function Insurers({ onBack, onOpen }: { onBack: () => void; onOpen: (id: string) => void }) {
  const { data, error, reload } = useLoad(fetchInsurers)
  return (
    <>
      <Header onBack={onBack} title="Insurance companies" />
      <Body>
        {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)
        : data.length === 0 ? <Notice body="We show only companies with a valid licence. There is none at the moment." icon={icons.shield} title="No company yet" />
        : <Words>All have a valid licence. The list goes by name and is not a recommendation.</Words>}
        {data?.map((one) => (
          <Press accessibilityLabel={one.name} key={one.id} onPress={() => onOpen(one.id)} style={[box.card, box.row]}>
            <Photo icon={icons.shield} style={logo} uri="" />
            <View style={box.fill}>
              <Words style={text.strong}>{one.name}</Words>
              <Words>{speciesWords(one.cover)}</Words>
              {!one.isAvailable && <Words>Only by phone at the moment</Words>}
            </View>
          </Press>
        ))}
      </Body>
    </>
  )
}
const logo = { borderRadius: 14, height: 52, width: 52 } as const

function Insurer({ id, onBack, onAsk }: { id: string; onBack: () => void; onAsk: () => void }) {
  const load = useCallback(() => api(`/pet-care/insurance-partners/${id}`, insurerSchema), [id])
  const { data, error, reload } = useLoad(load)
  if (!data) return <><Header onBack={onBack} title="Insurance company" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { name, licence, cover, isAvailable } = data
  const parts = [['What is covered', cover.covered], ['What is not covered', cover.notCovered], ['Waiting periods', cover.waitingPeriods], ['Animals', speciesWords(cover)]] as const
  return (
    <>
      <Header onBack={onBack} title={name} />
      <Body hasFooter={isAvailable}>
        {parts.map(([title, body]) => (
          <View key={title} style={box.card}>
            <Words style={text.strong}>{title}</Words>
            <Words>{body}</Words>
          </View>
        ))}
        <View style={box.card}>
          <Line name="Licence" value={licence.number} />
          <Line name="Valid until" value={showDay(licence.validUntil)} />
          <Words style={text.small}>{cover.regulatorText}</Words>
        </View>
        <Words style={text.small}>These words come from {name}. Only the papers of the policy count.</Words>
        {!isAvailable && <Words style={text.strong}>{name} takes no requests in the app at the moment. Please contact them yourself.</Words>}
        <Contacts contact={cover} name={name} />
      </Body>
      {isAvailable && <Footer problem=""><Btn label="Ask them to contact me" onPress={onAsk} /></Footer>}
    </>
  )
}

/* ---------- Consent ---------- */

function Ask({ id, pets, pet, onPetId, onAddPet, onBack, onOpen, onDone }: {
  id: string; pets: PetDto[]; pet: PetDto | undefined; onPetId: (id: string) => void; onAddPet: () => void; onBack: () => void; onOpen: (id: string) => void; onDone: (id: string) => Promise<void>
}) {
  if (pet) return <AskFor id={id} onBack={onBack} onDone={onDone} onOpen={onOpen} onPetId={onPetId} pet={pet} pets={pets} />
  return (
    <>
      <Header onBack={onBack} title="Ask for a contact" />
      <Body><Notice action={{ label: 'Add a pet', onPress: onAddPet }} body="The company needs to know which animal it is about." icon={icons.paw} title="Add your pet first" /></Body>
    </>
  )
}

function AskFor({ id, pets, pet, onPetId, onBack, onOpen, onDone }: { id: string; pets: PetDto[]; pet: PetDto; onPetId: (id: string) => void; onBack: () => void; onOpen: (id: string) => void; onDone: (id: string) => Promise<void> }) {
  const load = useCallback(() => api(`/pet-care/insurance-partners/${id}/preview?petId=${pet.id}`, referralPreviewSchema), [id, pet.id])
  const { data, error, isLoading, reload } = useLoad(load)
  const [problem, setProblem] = useState('')
  const isReady = data && !isLoading
  return (
    <>
      <Header onBack={onBack} title="Ask for a contact" />
      {!isReady && (
        <Body>
          {error && !isLoading ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        </Body>
      )}
      {isReady && (
        // Other details than those that were read need a new consent.
        <Consent
          key={`${pet.id} ${JSON.stringify([data.shared, data.consentText])}`}
          onDone={onDone}
          onOpen={onOpen}
          onPetId={(next) => {
            setProblem('')
            onPetId(next)
          }}
          onProblem={setProblem}
          onStale={() => void reload()}
          pet={pet}
          pets={pets}
          preview={data}
          problem={problem}
          providerId={id}
        />
      )}
    </>
  )
}

function Consent({ providerId, pets, pet, preview, problem, onPetId, onOpen, onDone, onProblem, onStale }: {
  providerId: string; pets: PetDto[]; pet: PetDto; preview: ReferralPreview; problem: string; onPetId: (id: string) => void; onOpen: (id: string) => void
  onDone: (id: string) => Promise<void>; onProblem: (problem: string) => void; onStale: () => void
}) {
  const [isAgreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const { shared, consentText, isAvailable, isCovered, openReferralId } = preview
  const canSend = isAvailable && isCovered && !openReferralId
  const send = async () => {
    const checked = sendReferralSchema.safeParse({ consentText, isAgreed, petId: pet.id, providerId, shared })
    if (!checked.success) return onProblem(checked.error.issues[0]!.message)
    setBusy(true)
    onProblem('')
    try {
      const { id } = await api('/pet-care/insurance-referrals', referralSchema, { body: checked.data, method: 'POST' })
      await onDone(id)
    } catch (e) {
      onProblem(whyOf(e))
      setBusy(false)
      // Shows what is true now. The owner reads it and agrees again.
      if (e instanceof ApiRequestError) onStale()
    }
  }
  return (
    <>
      <Body hasFooter={canSend}>
        {pets.length > 1 && <Pick label="For which pet?" onPick={onPetId} options={pets.map((one) => [one.id, one.name] as const)} value={pet.id} />}
        {openReferralId ? <Notice action={{ label: 'See your request', onPress: () => onOpen(openReferralId) }} body={`They already have your request for ${pet.name}.`} icon={icons.shield} title="Already sent" />
        : !isAvailable ? <Notice body="They take no requests in the app at the moment. Their phone number is on the page before." icon={icons.phone} title="Please call them" />
        : !isCovered ? <Notice body={`This company does not insure this kind of animal: ${speciesNames[shared.species].toLowerCase()}.`} icon={icons.shield} title={`Not for ${pet.name}`} />
        : (
          <>
            <Shared details={shared} title="This is what they get" />
            <Words>Something is wrong? Change it in the profile of {pet.name} or in your account first.</Words>
            <View style={box.card}>
              <Words>{consentText}</Words>
              <Check label="I agree" on={isAgreed} onChange={(on) => {
                setAgreed(on)
                onProblem('')
              }} />
            </View>
            <Words style={text.small}>Asking costs nothing, and you do not have to buy anything.</Words>
          </>
        )}
      </Body>
      {canSend && <Footer problem={problem}><Btn busy={busy} disabled={!isAgreed} label="Send my details" onPress={() => void send()} /></Footer>}
    </>
  )
}

/* ---------- One request ---------- */

const next: Record<ReferralDto['status'], (name: string) => string> = {
  sent: (name) => `${name} has your details and will contact you.`,
  received: (name) => `${name} has read your request and will contact you.`,
  contacted: (name) => `${name} says that they contacted you.`,
  closed: (name) => `This request has ended. For anything else, contact ${name} yourself.`,
  withdrawn: (name) => `You withdrew your consent. We deleted your details here and told ${name} to delete them too.`,
}

function Referral({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => Promise<unknown> }) {
  const path = `/pet-care/insurance-referrals/${id}`
  const load = useCallback(() => api(path, referralSchema), [path])
  const { data, error, reload } = useLoad(load, 15_000)
  const [isAsking, setAsking] = useState(false)
  if (!data) return <><Header onBack={onBack} title="Your request" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>
  const { status, partner, pet, shared, createdAt, withdrawnAt, partnerDeletedAt } = data
  return (
    <>
      <Header onBack={onBack} title={`Insurance for ${pet.name}`} />
      <Body>
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{partner.name}</Words>
            <StatusPill {...leadWords[status]} />
          </View>
          <Words>{next[status](partner.name)}</Words>
          <Line name="Sent" value={showTime(createdAt)} />
          {withdrawnAt && <Line name="Withdrawn" value={showTime(withdrawnAt)} />}
          {status === 'withdrawn' && <Line name={`Deleted by ${partner.name}`} value={partnerDeletedAt ? showTime(partnerDeletedAt) : 'Not confirmed yet'} />}
          <Line name="Number" value={leadNumber(id)} />
        </View>
        <Contacts contact={partner} name={partner.name} />
        {shared && <Shared details={shared} title="What they got" />}
        {!shared && status !== 'withdrawn' && <Words>We have deleted your details here, because the request is old. You can still withdraw your consent, so that {partner.name} deletes them too.</Words>}
        <View style={box.card}>
          <Words style={text.strong}>What you agreed to</Words>
          <Words>{data.consentText}</Words>
        </View>
        {status !== 'withdrawn' && <TextLink label="Withdraw my consent" onPress={() => setAsking(true)} />}
      </Body>
      {isAsking && (
        <WithdrawSheet
          isOpen={isOpenLead(status)}
          name={partner.name}
          onClose={() => setAsking(false)}
          onWithdraw={async () => {
            await api(`${path}/withdraw`, referralSchema, { method: 'POST' })
            await Promise.all([reload(), onChanged()])
          }}
        />
      )}
    </>
  )
}

function WithdrawSheet({ name, isOpen, onClose, onWithdraw }: { name: string; isOpen: boolean; onClose: () => void; onWithdraw: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const withdraw = async () => {
    setBusy(true)
    setError('')
    try {
      await onWithdraw()
      onClose()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} label="Withdraw" onPress={() => void withdraw()} tone="danger" />} onClose={onClose} title="Withdraw your consent?">
      <Words>We delete the details you sent, and tell {name} to delete them too.{isOpen ? ' They should not contact you about this request any more.' : ''}</Words>
      <Words>A policy you already have with {name} does not change. For that, contact them.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}
