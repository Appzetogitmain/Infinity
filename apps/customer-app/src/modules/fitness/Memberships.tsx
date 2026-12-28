import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { DAYS_AHEAD, membershipSchema, venuePageSchema } from '@shared/contracts/fitness'
import type { MembershipDto, PlanDto } from '@shared/contracts/fitness'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { EntryCode } from './EntryCode'
import { addDays, daysFrom, describeMembership, fullDay, plural, renewalDay, showDay, today } from './model'
import { Body, box, Btn, CancelSheet, Chip, Chips, Failed, Header, icons, Loading, Notice, Photo, Press, SectionHead, Sheet, Skeletons, StatusPill, Stepper, text, v, Words } from './parts'
import { PackageCard } from './Packages'
import { PayCard } from './Pay'
import { useFitness } from './store'
import { PlanSheet } from './Venue'

const reasons = ['I am moving away', 'I am not well', 'I found another gym', 'Another reason'] as const

export function Memberships() {
  const { back, home, memberships, open, packages, tabSpace } = useFitness()
  const { data, error, reload } = memberships
  return (
    <>
      <Header onBack={back} title="Your memberships" />
      <Body space={tabSpace}>
        <Btn label="My progress" onPress={() => open({ name: 'progress' })} tone="plain" />
        {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Skeletons height={110} />)}
        {data?.length === 0 && (
          <Notice action={{ label: 'Find a gym', onPress: home }} body="Your member card shows here once you join a gym." icon={icons.card} title="No memberships yet" />
        )}
        {data?.map((membership) => {
          const { label, tone } = describeMembership(membership)
          return (
            <Press accessibilityLabel={`${membership.venue.name}, ${label}`} key={membership.id} onPress={() => open({ id: membership.id, name: 'membership' })} style={box.card}>
              <View style={box.row}>
                <Photo style={styles.photo} uri={membership.venue.image} />
                <View style={box.fill}>
                  <Label adjustsFontSizeToFit={false} style={text.strong}>{membership.venue.name}</Label>
                  <Words style={text.small}>{membership.plan.name} · until {fullDay(membership.endDay)}</Words>
                </View>
                <StatusPill label={label} tone={tone} />
              </View>
            </Press>
          )
        })}
        {packages.data && packages.data.length > 0 && <SectionHead title="Packages and courses" />}
        {packages.data?.map((one) => <PackageCard key={one.id} one={one} />)}
      </Body>
    </>
  )
}

/** The member card, and everything a member can do with it. */
export function MembershipPage({ id }: { id: string }) {
  const { back, open, refresh } = useFitness()
  const load = useCallback(() => api(`/fitness/memberships/${id}`, membershipSchema), [id])
  const { data: membership, error, reload } = useLoad(load, 30_000)
  const [sheet, setSheet] = useState<'freeze' | 'cancel' | 'renew' | 'upgrade'>()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const update = useCallback(async () => {
    await reload()
    refresh()
  }, [refresh, reload])
  const close = () => setSheet(undefined)

  if (!membership) {
    return (
      <>
        <Header onBack={back} title="Membership" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const { plan, venue, freeze, closure, status, startDay, endDay } = membership
  const isClosed = closure !== null && closure.from <= today() && closure.to >= today()
  const { label } = describeMembership(membership)
  const renewal = renewalDay(membership, DAYS_AHEAD)
  const canEnter = status === 'active' && startDay <= today() && !isClosed
  const resume = async () => {
    setBusy(true)
    setProblem('')
    try {
      await api(`/fitness/memberships/${id}/resume`, membershipSchema, { method: 'POST' })
    } catch (e) {
      setProblem(messageOf(e))
    }
    await update()
    setBusy(false)
  }
  return (
    <>
      <Header onBack={back} title={venue.name} />
      <Body>
        <View style={styles.card}>
          <Label style={styles.small}>{label.toUpperCase()}</Label>
          <Label adjustsFontSizeToFit={false} style={styles.plan}>{plan.name}</Label>
          <Label style={styles.name}>{membership.customer.name}</Label>
          <Label style={styles.small}>{fullDay(startDay)} to {fullDay(endDay)}</Label>
          {membership.daysLeft > 0 && <Label style={styles.small}>{plural(membership.daysLeft, 'day')} left</Label>}
        </View>

        {status === 'awaiting_payment' && membership.paymentStatus === 'due' && (
          <View style={box.card}>
            <PayCard deadlineAt={membership.deadlineAt} id={id} onPaid={update} totalPaise={membership.totalPaise} />
          </View>
        )}
        {canEnter && <EntryCode id={id} kind="membership" onClose={() => void update()} />}
        {closure && (
          <View style={box.card}>
            <Label style={text.strong}>{isClosed ? `Closed until ${showDay(closure.to)}` : `Closed ${showDay(closure.from)} to ${showDay(closure.to)}`}</Label>
            <Words>{closure.reason}</Words>
            <Words>Your membership lasts longer by these days.</Words>
          </View>
        )}
        {freeze && (
          <View style={box.card}>
            <Label style={text.strong}>Frozen {showDay(freeze.from)} to {showDay(freeze.to)}</Label>
            <Words>You cannot enter or book with it on these days. The last day of your membership has moved by the same number of days.</Words>
            {problem !== '' && <Words style={text.error}>{problem}</Words>}
            <Btn busy={busy} label={status === 'frozen' ? 'Start again today' : 'Take back the freeze'} onPress={() => void resume()} tone="plain" />
          </View>
        )}

        <View style={box.card}>
          <Words>{plan.includesClasses ? 'Group classes are included. Choose your membership when you book.' : 'Group classes are paid separately.'}</Words>
          {plan.freezeDays > 0 && <Words>{plural(membership.freezeDaysLeft, 'freeze day')} left of {plan.freezeDays}.</Words>}
          <Words>{membership.totalPaise ? `Price ${rupees(membership.totalPaise)}` : ''}</Words>
          {membership.refundPaise > 0 && <Words>{rupees(membership.refundPaise)} went back to your Infinity balance.</Words>}
        </View>

        {status === 'active' && !freeze && membership.freezeDaysLeft > 0 && <Btn label="Freeze" onPress={() => setSheet('freeze')} tone="plain" />}
        {canEnter && !freeze && membership.paymentStatus === 'paid' && <Btn label="Upgrade" onPress={() => setSheet('upgrade')} tone="plain" />}
        {renewal && <Btn label="Renew" onPress={() => setSheet('renew')} tone="plain" />}
        {membership.visitsLeft !== null && <Words>{plural(membership.visitsLeft, 'visit')} left.</Words>}
        {['paid', 'offline'].includes(membership.paymentStatus) && membership.totalPaise > 0 && <Btn label="Receipt" onPress={() => open({ id, name: 'receipt' })} tone="plain" />}
        <Btn label="Open the gym" onPress={() => open({ id: venue.id, name: 'venue' })} tone="plain" />
        {membership.canCancel && <Btn label="Cancel membership" onPress={() => setSheet('cancel')} tone="danger" />}
        {membership.canCancel && membership.paymentStatus === 'paid' && (
          <Words style={text.small}>{rupees(membership.cancelRefundPaise)} goes back to your Infinity balance.</Words>
        )}
      </Body>
      {sheet === 'freeze' && <FreezeSheet membership={membership} onClose={close} onDone={update} />}
      {sheet === 'upgrade' && <UpgradeSheet membership={membership} onClose={close} />}
      {sheet === 'renew' && renewal && <PlanSheet venueId={venue.id} from={renewal} onClose={close} plan={plan} />}
      {sheet === 'cancel' && (
        <CancelSheet
          label="Cancel membership"
          onCancel={async (reason) => {
            await api(`/fitness/memberships/${id}/cancel`, membershipSchema, { body: { reason }, method: 'POST' })
            await update()
          }}
          onClose={close}
          reasons={reasons}
        />
      )}
    </>
  )
}

/** The plans of this gym that cost more, then the price of the chosen one. */
function UpgradeSheet({ membership, onClose }: { membership: MembershipDto; onClose: () => void }) {
  const load = useCallback(() => api(`/fitness/venues/${membership.venue.id}`, venuePageSchema), [membership.venue.id])
  const { data, error, reload } = useLoad(load)
  const [chosen, setChosen] = useState<PlanDto>()
  if (chosen) return <PlanSheet venueId={membership.venue.id} from={today()} onClose={onClose} plan={chosen} upgradeFrom={membership.id} />
  const better = data?.plans.filter(({ pricePaise }) => pricePaise > membership.totalPaise - membership.joiningFeePaise)
  return (
    <Sheet onClose={onClose} title="Upgrade your membership">
      <Words>The new plan starts today. What you have not used of this one is taken off its price.</Words>
      {!better && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {better?.length === 0 && <Words style={text.strong}>You already have the highest plan of this gym.</Words>}
      {better?.map((plan) => (
        <Press accessibilityLabel={`Choose ${plan.name}`} key={plan.id} onPress={() => setChosen(plan)} style={box.card}>
          <View style={box.between}>
            <View style={box.fill}>
              <Label adjustsFontSizeToFit={false} style={text.strong}>{plan.name}</Label>
              <Words style={text.small}>{plural(plan.months, 'month')}{plan.includesClasses ? ' · classes included' : ''}</Words>
            </View>
            <Label style={text.strong}>{rupees(plan.pricePaise)}</Label>
          </View>
        </Press>
      ))}
    </Sheet>
  )
}

function FreezeSheet({ membership, onClose, onDone }: { membership: MembershipDto; onClose: () => void; onDone: () => Promise<void> }) {
  const { endDay, freezeDaysLeft, startDay } = membership
  // From today, or from the first day of a membership that has not started, for a month at most.
  const [choices] = useState(() => daysFrom(startDay > today() ? startDay : today(), 30).filter((day) => day <= endDay))
  const [from, setFrom] = useState(choices[0]!)
  const [count, setCount] = useState(Math.min(7, freezeDaysLeft))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const to = addDays(from, count - 1)
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      await api(`/fitness/memberships/${membership.id}/freeze`, membershipSchema, { body: { from, to }, method: 'POST' })
      await onDone()
      onClose()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }
  return (
    <Sheet footer={<Btn busy={busy} label={`Freeze for ${plural(count, 'day')}`} onPress={() => void save()} />} onClose={onClose} title="Freeze membership">
      <Label style={text.strong}>From</Label>
      <Chips>
        {choices.map((day) => (
          <Chip key={day} label={showDay(day)} on={day === from} onPress={() => setFrom(day)} />
        ))}
      </Chips>
      <View style={box.between}>
        <Label style={text.strong}>Days ({freezeDaysLeft} left)</Label>
        <Stepper name="day" onStep={(by) => setCount((now) => Math.max(1, Math.min(freezeDaysLeft, now + by)))} quantity={count} />
      </View>
      <Words>Frozen until {fullDay(to)}. Your membership then ends on {fullDay(addDays(endDay, count))} instead of {fullDay(endDay)}.</Words>
      <Words style={text.small}>Classes you booked with this membership on these days are cancelled.</Words>
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  photo: { borderRadius: 14, height: 52, width: 52 },
  card: { backgroundColor: v.deep, borderRadius: 24, boxShadow: `0px 8px 18px ${v.deep}40`, gap: 6, padding: 20 },
  small: { color: '#FFFFFFE0', fontSize: 12, fontWeight: '700' },
  plan: { color: v.lime, fontSize: 22, fontWeight: '800' },
  name: { color: v.white, fontSize: 15, fontWeight: '600' },
})
