import { useCallback, useEffect, useState } from 'react'
import { partnerServices } from '@shared/contracts/partners'
import type { PartnerDocumentDto, PartnerService, PartnerSignupDto } from '@shared/contracts/partners'
import { BackHandler, Platform } from 'react-native'
import type { User } from '../auth'
import { partnerModules } from '../partners'
import { Button, Failed, Loading, Page } from '../ui'
import { useLoad } from '../useLoad'
import { ApplyStep } from './ApplyStep'
import { DetailsStep } from './DetailsStep'
import { loadPartner } from './load'
import { canOpen, firstScreen, myServices, opensEarly, prefillOf } from './model'
import { MyServices } from './MyServices'
import { ServicesStep } from './ServicesStep'

/** How often the open app asks whether an admin has answered. */
const REFRESH_MS = 30_000

/** A screen the partner moved to. Without one, `firstScreen` decides. */
type Screen = { name: 'details' | 'choose' | 'services' } | { name: 'apply'; services: readonly PartnerService[]; page: number }

/**
 * Everything after the login: the sign-up, the list of the partner's services, and the business that is open.
 * `open` is the service that was open last; the app keeps it on the phone, so it opens again at once.
 */
export function PartnerHome({ user, open, onOpen, onLogout }: {
  user: User
  open: PartnerService | undefined
  onOpen: (service: PartnerService | undefined) => void
  onLogout: () => void
}) {
  // An open business asks the server itself, so this stops asking while one is open.
  const { data, error, reload, change } = useLoad(loadPartner, open ? 0 : REFRESH_MS, 'partner')
  const [screen, setScreen] = useState<Screen>()

  const mine = data ? myServices(data.signup.applications, data.running, partnerServices) : []
  const openable = data ? mine.filter(canOpen).map(({ service }) => service) : undefined
  // A partner with one business goes straight into it, until they ask for the list.
  const only = !screen && mine.length === 1 && openable?.length === 1 ? openable[0] : undefined
  // Until the server answers, the business that was open before is opened: it was allowed then.
  const showing = open && (!openable || openable.includes(open)) ? open : only
  const start = data ? firstScreen(data.signup.profile !== null, mine) : undefined
  const at = screen ?? (start ? { name: start } : undefined)

  const show = useCallback((signup: PartnerSignupDto) => change((now) => ({ ...now, signup })), [change])
  const addDocument = (document: PartnerDocumentDto) =>
    change((now) => ({
      ...now,
      signup: { ...now.signup, documents: [...now.signup.documents.filter((one) => one.key !== document.key), document] },
    }))

  // The first step that is shown stays, so an answer that arrives later does not move the partner away.
  if (!screen && start && start !== 'services') setScreen({ name: start })

  useEffect(() => {
    if (only && only !== open) onOpen(only)
  }, [only, open, onOpen])

  /** Where the back button of this screen leads, or nothing when it is the first one. */
  const back =
    at?.name === 'details' && (mine.length || data?.signup.profile) ? { name: mine.length ? ('services' as const) : ('choose' as const) }
    : at?.name === 'choose' ? (mine.length ? { name: 'services' as const } : { name: 'details' as const })
    : at?.name === 'apply' && at.page > 0 ? { ...at, page: at.page - 1 }
    : at?.name === 'apply' ? (at.services.length === 1 && mine.some(({ service }) => service === at.services[0]) ? { name: 'services' as const } : { name: 'choose' as const })
    : undefined

  useEffect(() => {
    if (showing || !back || Platform.OS === 'web') return
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen(back)
      return true
    })
    return () => button.remove()
  })

  if (showing) {
    const Module = partnerModules[showing]
    if (Module) {
      return (
        <Module
          onLogout={onLogout}
          onServices={() => {
            setScreen({ name: 'services' })
            onOpen(undefined)
          }}
          prefill={data ? prefillOf(data.signup, showing) : undefined}
          user={user}
        />
      )
    }
  }
  if (!data || !at) {
    return (
      <Page plain title="Infinity Partner">
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
        {error ? <Button label="Log out" onPress={onLogout} tone="soft" /> : null}
      </Page>
    )
  }

  const goBack = back ? () => setScreen(back) : undefined
  if (at.name === 'details') {
    return (
      <DetailsStep
        name={user.name}
        onBack={goBack}
        onLogout={onLogout}
        onSaved={(signup) => {
          show(signup)
          setScreen({ name: 'choose' })
        }}
        phone={user.phone}
        signup={data.signup}
      />
    )
  }
  if (at.name === 'choose') {
    return (
      <ServicesStep
        mine={mine}
        onBack={goBack}
        onLogout={onLogout}
        onNext={(services) => setScreen({ name: 'apply', page: 0, services })}
      />
    )
  }
  if (at.name === 'apply') {
    return (
      <ApplyStep
        onBack={() => setScreen(back)}
        onChanged={show}
        onDocument={addDocument}
        onSent={() => {
          setScreen({ name: 'services' })
          // The next step is inside the module, so the partner does not have to find it.
          const [service] = at.services
          if (at.services.length === 1 && service && opensEarly.includes(service)) onOpen(service)
        }}
        onPage={(page) => setScreen({ ...at, page })}
        page={at.page}
        services={at.services}
        signup={data.signup}
      />
    )
  }
  return (
    <MyServices
      error={error ?? ''}
      mine={mine}
      // The details come first for someone whose business was running before sign-ups existed.
      onAdd={() => setScreen({ name: data.signup.profile ? 'choose' : 'details' })}
      onFix={(service) => setScreen({ name: 'apply', page: 0, services: [service] })}
      onLogout={onLogout}
      onOpen={(service) => {
        setScreen({ name: 'services' })
        onOpen(service)
      }}
      onRefresh={reload}
      user={user}
    />
  )
}
