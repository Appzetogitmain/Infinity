import { useCallback, useEffect, useState } from 'react'
import { hsJobSchema, hsJobsSchema, hsMeSchema } from '@shared/contracts/home-services'
import type { HsJob, HsMe } from '@shared/contracts/home-services'
import { Bell, BriefcaseBusiness, CalendarOff, CircleCheck, Coins, GraduationCap, House, IndianRupee, LayoutGrid, ListTodo, LogOut, Menu, Siren, Star, UserRound, UsersRound, Wallet } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Kpi, Kpis, StatusCard } from '../../dashboard'
import { locate } from '../../location'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Card, Empty, Failed, Fill, Heading, Loading, MenuRow, Page, Row, Segment, Strong, Tabs, Text, Toasts, useNow } from '../../ui'
import { useLoad } from '../../useLoad'
import { useRing } from '../../useRing'
import { JobPage } from './JobPage'
import { isOpen, rupees, showWhen, todayOf, whatIn } from './model'
import { Earnings, ProfilePage } from './More'
import { JobCard, path, useAct } from './parts'
import { SosSheet } from './Sos'
import { CreditsPage, LeavePage, NoticesPage, TrainingPage, WorkersPage } from './Team'

const fetchMe = () => api(`${path}/me`, hsMeSchema)
const fetchJobs = () => api(`${path}/jobs`, hsJobsSchema)
const fetchOffers = () => api(`${path}/offers`, hsJobsSchema)
const tabs = [['home', 'Home', House], ['jobs', 'Jobs', BriefcaseBusiness], ['earnings', 'Earnings', Wallet], ['more', 'More', Menu]] as const
type Tab = (typeof tabs)[number][0]
/** A page over the tabs, opened under More. */
type Over = 'profile' | 'credits' | 'training' | 'leave' | 'workers' | 'notices'
/** Long, short, long, and again. */
const RING = [0, 800, 500, 800, 500]
const PLACE_EVERY = 15_000

/** Home Service & Repairs (M04) for a professional: online or offline, new jobs, the visit itself and the money. */
export function HomeServicesPartner(props: PartnerModuleProps) {
  return (
    <Toasts>
      <Start {...props} />
    </Toasts>
  )
}

function Start(props: PartnerModuleProps) {
  const { data: me, error, reload, change } = useLoad(fetchMe, 60_000, 'home-services-me')
  if (me) return <Professional {...props} me={me} onMe={(next) => change(() => next)} />
  return (
    <Page onRefresh={reload} title="Home Service">
      {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      {error && <Button label="My services" onPress={props.onServices} tone="soft" />}
      {error && <Button label="Log out" onPress={props.onLogout} tone="soft" />}
    </Page>
  )
}

/** Tells the customer where the professional is, while one is on the way. Only while the app is open. */
function useSharedPlace(isOn: boolean) {
  useEffect(() => {
    if (!isOn) return
    // A place that is missed is no harm: the next one comes soon.
    const send = () => void locate().then((place) => api(`${path}/location`, z.null(), { body: place, method: 'POST' })).catch(() => undefined)
    send()
    const timer = setInterval(send, PLACE_EVERY)
    return () => clearInterval(timer)
  }, [isOn])
}

function Professional({ me, onMe, user, onLogout, onServices }: PartnerModuleProps & { me: HsMe; onMe: (me: HsMe) => void }) {
  const [tab, setTab] = useState<Tab>('home')
  const [openId, setOpenId] = useState<string>()
  const [over, setOver] = useState<Over>()
  const [isAlarm, setAlarm] = useState(false)
  const [view, setView] = useState<'open' | 'past'>('open')
  /** Offers whose ringing was stopped. */
  const [quiet, setQuiet] = useState<readonly string[]>([])
  const jobs = useLoad(fetchJobs, 20_000, 'home-services-jobs')
  const offers = useLoad(fetchOffers, 8_000)
  const { act, busy } = useAct()
  const now = useNow(30_000)
  const all = jobs.data ?? []
  const waiting = me.isOnline ? (offers.data ?? []) : []
  useRing(waiting.some(({ id }) => !quiet.includes(id)), RING)
  useSharedPlace(all.some((job) => job.status === 'on_the_way'))

  const refresh = () => {
    void jobs.reload()
    void offers.reload()
  }
  const closeJob = useCallback(() => setOpenId(undefined), [])
  const closeOver = useCallback(() => setOver(undefined), [])
  const closeAlarm = useCallback(() => setAlarm(false), [])
  const reloadMe = () => void fetchMe().then(onMe, () => undefined)
  if (openId) return <JobPage id={openId} onBack={closeJob} onChanged={refresh} />
  if (over === 'profile') return <ProfilePage me={me} onBack={closeOver} onSaved={onMe} />
  if (over === 'credits') return <CreditsPage onBack={closeOver} onChanged={reloadMe} perJob={me.creditsPerJob} />
  if (over === 'training') return <TrainingPage onBack={closeOver} onChanged={reloadMe} />
  if (over === 'leave') return <LeavePage onBack={closeOver} />
  if (over === 'workers') return <WorkersPage onBack={closeOver} />
  if (over === 'notices') return <NoticesPage onBack={closeOver} />

  const switchOn = (isOnline: boolean) =>
    void act(async () => {
      onMe(await api(`${path}/me`, hsMeSchema, { body: { isOnline }, method: 'PATCH' }))
      void offers.reload()
    })
  const accept = async ({ id }: HsJob) => {
    const worked = await act(() => api(`${path}/offers/${id}/accept`, hsJobSchema, { method: 'POST' }), 'The job is yours.')
    refresh()
    if (worked) setOpenId(id)
  }
  const refuse = ({ id }: HsJob) =>
    void act(async () => {
      await api(`${path}/offers/${id}/refuse`, z.null(), { method: 'POST' })
      offers.change((list) => list.filter((job) => job.id !== id))
    })

  const running = all.filter((job) => isOpen(job.status)).sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
  const bar = <Tabs badges={{ home: waiting.length, jobs: running.length }} onChange={setTab} tabs={tabs} value={tab} />

  if (tab === 'earnings') return <Earnings onChanged={reloadMe} tabs={bar} />
  if (tab === 'jobs') {
    const shown = view === 'open' ? running : all.filter((job) => !isOpen(job.status))
    return (
      <Page flush onRefresh={jobs.reload} tabs={bar} tail={<Segment onChange={setView} options={[['open', 'Open', running.length], ['past', 'Past']]} value={view} />} title="Jobs">
        {!jobs.data ? (jobs.error ? <Failed error={jobs.error} onRetry={() => void jobs.reload()} /> : <Loading />) : null}
        {jobs.data && !shown.length && <Empty icon={BriefcaseBusiness}>{view === 'open' ? 'No open jobs. Go online to get new ones.' : 'Finished jobs show here.'}</Empty>}
        {shown.map((job) => <JobCard job={job} key={job.id} onPress={() => setOpenId(job.id)} />)}
      </Page>
    )
  }
  if (tab === 'more') {
    return (
      <Page flush overlay={isAlarm ? <SosSheet onClose={closeAlarm} /> : undefined} tabs={bar} title="More">
        <Box>
          <Strong>{me.name}</Strong>
          <Text tone="muted">{`+91 ${user.phone.slice(-10)}`}</Text>
          {me.levelName ? <Text>{me.levelName}</Text> : null}
          <Text tone="muted">{me.ratingCount ? `★ ${me.rating} from ${me.ratingCount} ratings` : 'No ratings yet'}</Text>
        </Box>
        <Card title="My business">
          <MenuRow icon={UserRound} onPress={() => setOver('profile')} sub={[me.city || 'Every city', me.categoryIds.length ? `${me.categoryIds.length} kinds of work` : 'All kinds of work'].join(' · ')} title="My work" />
          <MenuRow icon={IndianRupee} sub={`We keep ${me.commissionPercent}% of the services. The rest is yours.`} title="Commission" />
          <MenuRow icon={Coins} onPress={() => setOver('credits')} sub={me.subscriptionEndsAt ? 'Subscription is running' : `${me.credits} credits`} title="Credits and subscription" />
          <MenuRow icon={GraduationCap} onPress={() => setOver('training')} sub={me.isTrained ? `Passed with ${me.trainingScore}%` : me.trainingRequired ? 'Needed before you get jobs' : 'Videos and a test'} title="Training" />
          <MenuRow icon={UsersRound} onPress={() => setOver('workers')} sub="People who work for you" title="My helpers" />
          <MenuRow icon={CalendarOff} onPress={() => setOver('leave')} sub={me.offlineNeedsApproval ? 'You need this to go offline' : 'Days without new jobs'} title="Time away" />
          <MenuRow icon={Bell} onPress={() => setOver('notices')} title="Messages" />
          <MenuRow danger icon={Siren} onPress={() => setAlarm(true)} sub="Tells our team where you are" title="Emergency" />
          <MenuRow icon={LayoutGrid} onPress={onServices} title="My services" />
          <MenuRow danger icon={LogOut} onPress={onLogout} title="Log out" />
        </Card>
      </Page>
    )
  }

  const today = todayOf(all, now)
  return (
    <Page flush onRefresh={async () => { await Promise.all([jobs.reload(), offers.reload()]) }} tabs={bar} title={me.name}>
      <StatusCard
        disabled={busy || !me.isActive}
        onPress={() => switchOn(!me.isOnline)}
        state={me.isActive ? (me.isOnline ? 'on' : 'off') : 'waiting'}
        sub={!me.isActive ? 'Please contact support.' : me.isOnline ? 'New jobs ring here while the app is open.' : 'Go online to get new jobs.'}
        title={!me.isActive ? 'Your account is switched off' : me.isOnline ? 'You are online' : 'You are offline'}
      />
      {waiting.length > 0 && <Heading>New jobs</Heading>}
      {waiting.map((job) => (
        <Box alert key={job.id}>
          <Row>
            <Fill><Strong>{job.isInstant ? 'As soon as possible' : showWhen(job.scheduledAt, now)}</Strong></Fill>
            <Strong>{`You get ${rupees(job.earnPaise)}`}</Strong>
          </Row>
          <Text>{whatIn(job)}</Text>
          <Text tone="muted">{`${job.customerName} · ${job.area}`}</Text>
          <Row>
            <Fill><Button disabled={busy} label="Refuse" onPress={() => refuse(job)} tone="soft" /></Fill>
            <Fill><Button busy={busy} label="Accept" onPress={() => void accept(job)} /></Fill>
          </Row>
          {!quiet.includes(job.id) && <Button label="Stop ringing" onPress={() => setQuiet([...quiet, job.id])} tone="soft" />}
        </Box>
      ))}
      <Kpis>
        <Kpi icon={IndianRupee} label="Earned" money format={rupees} note="today" value={jobs.data && today.earnedPaise} />
        <Kpi icon={CircleCheck} label="Finished" note="today" value={jobs.data && today.done} />
        <Kpi icon={ListTodo} label="To do" note="today" value={jobs.data && today.open} />
        <Kpi icon={Star} label="Ratings" note={me.ratingCount ? `★ ${me.rating}` : 'none yet'} value={me.ratingCount} />
      </Kpis>
      <Heading>Next jobs</Heading>
      {running.slice(0, 5).map((job) => <JobCard job={job} key={job.id} onPress={() => setOpenId(job.id)} />)}
      {jobs.data && !running.length && <Empty icon={BriefcaseBusiness}>{me.isOnline ? 'Nothing planned. New jobs show here at once.' : 'Nothing planned. Go online to get jobs.'}</Empty>}
      {jobs.error && !jobs.data && <Failed error={jobs.error} onRetry={() => void jobs.reload()} />}
    </Page>
  )
}
