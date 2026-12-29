import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BackHandler } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import { workNames } from '@shared/contracts/pet-care'
import { documentNames, documentSchema, ownedProviderSchema, requiredDocuments } from '@shared/contracts/pet-care/partner'
import type { OwnedProviderDto } from '@shared/contracts/pet-care/partner'
import { FileText, PawPrint, Plus } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../api'
import { Box, Button, Choices, Failed, Fill, Heading, Loading, MenuRow, Page, Row, Strong, Text, Thumb, Toasts } from '../../ui'
import { readSaved, storage } from '../../storage'
import type { Prefill } from '../../signup/model'
import { useLoad } from '../../useLoad'
import { sendNow, useWaiting } from './LivestockQueue'
import { Papers } from './Papers'
import { ProviderForm } from './ProviderForm'
import { Steps, Welcome } from './Welcome'
import { Work } from './Work'
import { missingPapers, registrationWarning } from './model'
import { canPickFile } from './upload'

const providersSchema = z.array(ownedProviderSchema)
const papersSchema = z.array(documentSchema)
const SAVED = 'petProviders'
/** Kept on the phone too: a vet opens the app at a farm without network. Logging out clears it. */
async function fetchMine() {
  try {
    const mine = await api('/pet-care/partner/providers', providersSchema)
    await storage.setItem(SAVED, JSON.stringify(mine)).catch(() => undefined)
    return mine
  } catch (error) {
    const saved = error instanceof ApiRequestError ? undefined : providersSchema.safeParse(await readSaved(SAVED).catch(() => undefined))
    if (!saved?.success || !saved.data.length) throw error
    return saved.data
  }
}
type User = { phone: string; name: string }
type Shell = { user: User; onLogout: () => void; onServices: () => void; prefill: Prefill | undefined }
/** A page over the first one. */
type Sheet = 'details' | 'papers' | 'new'

/** Pet Care (M08) for everyone who works with animals, from a vet to a shelter. */
export function PetCarePartner(props: Shell) {
  return (
    <Toasts>
      <Owner {...props} />
    </Toasts>
  )
}

/** Welcomes someone new, and shows the business to someone who registered. */
function Owner({ user, onLogout, onServices, prefill }: Shell) {
  const { data: providers, error, reload } = useLoad(fetchMine, 60_000)
  const [providerId, setProviderId] = useState<string>()
  const [sheet, setSheet] = useState<Sheet>()
  const close = useCallback(() => setSheet(undefined), [])
  const unsent = useWaiting('/pet-care/partner/providers').length

  useEffect(() => {
    if (!sheet) return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => button.remove()
  }, [sheet, close])

  const account = (
    <Box>
      <Strong>Your login</Strong>
      <Text tone="muted">+91 {user.phone}</Text>
      {unsent > 0 && (
        <>
          <Text tone="danger">Notes of a farm visit are only on this phone. Logging out deletes them.</Text>
          <Button label="Send them now" onPress={() => void sendNow().catch(() => undefined)} />
        </>
      )}
      <Button label="My services" onPress={onServices} tone="soft" />
      <Button label={unsent ? 'Log out and lose them' : 'Log out'} onPress={onLogout} tone={unsent ? 'danger' : 'soft'} />
    </Box>
  )
  if (!providers) {
    return (
      <Page title="Pet Care">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error && account}
      </Page>
    )
  }

  const provider = providers.find(({ id }) => id === providerId) ?? providers[0]
  const form = { ownerName: user.name, phone: user.phone }
  const registered = async (id: string) => {
    await reload()
    setProviderId(id)
    close()
  }
  if (!provider && sheet !== 'new') return <Welcome name={user.name} onStart={() => setSheet('new')}>{account}</Welcome>
  // Only the first business is the one that was typed at the sign-up.
  if (!provider || sheet === 'new') return <ProviderForm {...form} key="new" onBack={close} onDone={registered} prefill={provider ? undefined : prefill} />

  return (
    <Business key={provider.id} onChanged={reload} onSheet={setSheet} provider={provider} sheet={sheet} user={user}>
      {providers.length > 1 && (
        <Choices label="Business" onPress={setProviderId} options={providers.map(({ id, name }) => [id, name] as const)} value={provider.id} />
      )}
      {account}
    </Business>
  )
}

function Business({ provider, user, sheet, onSheet, onChanged, children }: {
  provider: OwnedProviderDto
  user: User
  sheet: Sheet | undefined
  onSheet: (sheet: Sheet | undefined) => void
  onChanged: () => Promise<void>
  children: ReactNode
}) {
  const load = useCallback(() => api(`/pet-care/partner/providers/${provider.id}/documents`, papersSchema), [provider.id])
  const { data: papers, error, reload } = useLoad(load)
  const refresh = () => Promise.all([onChanged(), reload()])
  const close = () => onSheet(undefined)

  if (sheet === 'details') {
    return (
      <ProviderForm
        onBack={close}
        onDone={async () => {
          await onChanged()
          close()
        }}
        ownerName={user.name}
        phone={user.phone}
        provider={provider}
      />
    )
  }
  if (sheet === 'papers' && papers) return <Papers onBack={close} onSent={refresh} papers={papers} provider={provider} />

  const missing = papers ? missingPapers(requiredDocuments(provider.works), papers) : []
  const isApproved = provider.approvalStatus === 'approved'
  const warning = isApproved ? registrationWarning(provider) : ''
  const about = (
    <>
      <Standing provider={provider} />
      {provider.approvalStatus === 'pending' && papers && (
        <Steps
          steps={[
            { isDone: true, sub: 'We have what you do and where.', title: 'Your details' },
            {
              ...(canPickFile ? { action: { label: 'Send papers', onPress: () => onSheet('papers') } } : {}),
              isDone: missing.length === 0,
              sub: missing.length ? `${canPickFile ? 'Still needed' : 'Our team will ask you for'}: ${missing.map((kind) => documentNames[kind].toLowerCase()).join(' and ')}` : 'We have them all.',
              title: 'Your papers',
            },
            { sub: 'Our team looks at them and may call you.', title: 'We check them' },
            { sub: 'This opens when you are approved.', title: 'Set your prices and start' },
          ]}
        />
      )}
      {error ? <Text tone="danger">{error}</Text> : null}
      {warning !== '' && (
        <Box alert>
          <Strong>Registration</Strong>
          <Text tone="muted">{warning}</Text>
        </Box>
      )}
      {provider.approvalStatus !== 'pending' && missing.length > 0 && (
        <Box alert={canPickFile && !isApproved}>
          <Strong>{isApproved ? 'We still need some papers' : 'Papers are missing'}</Strong>
          <Text tone="muted">
            {isApproved ? 'You can go on working. ' : ''}
            {!canPickFile ? 'Our team will ask you for them: ' : isApproved ? 'Please send us: ' : 'We cannot approve you without them: '}
            {missing.map((kind) => documentNames[kind].toLowerCase()).join(' and ')}.
          </Text>
          <Button label={canPickFile ? 'Send papers' : 'See the papers'} onPress={() => onSheet('papers')} tone={canPickFile ? 'primary' : 'soft'} />
        </Box>
      )}
    </>
  )
  const more = (
    <>
      <Heading>Your business</Heading>
      <Box>
        <MenuRow icon={PawPrint} onPress={() => onSheet('details')} sub="Address, animals, photo, visits and fees" title="Details" />
        <MenuRow icon={FileText} onPress={() => onSheet('papers')} sub="Identity and registration" title="Papers" />
        <MenuRow icon={Plus} onPress={() => onSheet('new')} sub="Another clinic, shop, shelter or other work with animals" title="Add one more" />
      </Box>
      {children}
    </>
  )
  if (provider.approvalStatus !== 'approved') return <Page onRefresh={refresh} title={provider.name}>{about}{more}</Page>
  return <Work about={about} more={more} onChanged={refresh} provider={provider} />
}

/** Where the registration stands. */
function Standing({ provider }: { provider: OwnedProviderDto }) {
  const [title, words] =
    provider.approvalStatus === 'rejected' ? ['Not approved', `${provider.rejectionReason} Change it and send it again.`]
    : provider.approvalStatus === 'pending' ? ['Waiting for approval', 'Our team is looking at your registration. Customers find you once it is approved.']
    : provider.isActive ? ['You are approved', provider.isAccepting ? 'Customers can find you.' : 'You take no new bookings now.']
    : ['Switched off', 'Our team has hidden you from customers. Please contact support.']
  return (
    <Box alert={provider.approvalStatus === 'rejected' || (provider.approvalStatus === 'approved' && !provider.isActive)}>
      <Row>
        <Thumb icon={PawPrint} image={provider.image && photoUrl(provider.image)} size={56} />
        <Fill>
          <Strong>{title}</Strong>
          <Text size="caption" tone="muted">{provider.works.map((work) => workNames[work]).join(' · ')}</Text>
        </Fill>
      </Row>
      <Text tone="muted">{words}</Text>
    </Box>
  )
}
