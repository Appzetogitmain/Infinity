import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { planInputSchema, planSchema, reviewSchema } from '@shared/contracts/fitness'
import type { PlanDto } from '@shared/contracts/fitness'
import { earningsSchema } from '@shared/contracts/fitness/partner'
import type { OwnedVenueDto } from '@shared/contracts/fitness/partner'
import { Building2, CalendarX2, CreditCard, Dumbbell, Star, Ticket, Wallet } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Empty, Failed, Fill, Heading, Input, Loading, MenuRow, Page, Row, Stars, Strong, Tag, Text, Toggle } from '../../ui'
import { messageOf, useBusy, useLoad } from '../../useLoad'
import { dayOf, inForm, plural, rupees, showDay, toCount, toPaise } from './model'

export type MorePage = 'plans' | 'day-passes' | 'closures' | 'earnings' | 'reviews' | 'details' | 'new-venue'

export function More({ venue, onOpen, children }: { venue: OwnedVenueDto; onOpen: (page: MorePage) => void; children: ReactNode }) {
  return (
    <>
      <Heading>Your business</Heading>
      <Box>
        <MenuRow icon={CreditCard} onPress={() => onOpen('plans')} sub="Membership prices, freeze days and rules" title="Plans" />
        <MenuRow icon={Ticket} onPress={() => onOpen('day-passes')} sub="Who comes with a day pass, and who came" title="Day passes" />
        <MenuRow icon={Wallet} onPress={() => onOpen('earnings')} sub="What you earned, what is due and payouts" title="Earnings" />
        <MenuRow
          icon={Star}
          onPress={() => onOpen('reviews')}
          sub={venue.ratingCount ? `${venue.rating.toFixed(1)} from ${plural(venue.ratingCount, 'rating')}` : 'Not rated yet'}
          title="Ratings and reviews"
        />
      </Box>
      <Heading>Your gyms and studios</Heading>
      <Box>
        <MenuRow icon={CalendarX2} onPress={() => onOpen('closures')} sub="For repairs or a holiday. Memberships last longer" title="Closed days" />
        <MenuRow icon={Building2} onPress={() => onOpen('details')} sub="Address, timings, day pass and photo" title="Gym details" />
        <MenuRow icon={Dumbbell} onPress={() => onOpen('new-venue')} sub="Another branch or studio" title="Add one more" />
      </Box>
      {children}
    </>
  )
}

/* ---------- Plans ---------- */

const plansSchema = z.array(planSchema)

export function PlansPage({ venue, onBack }: { venue: OwnedVenueDto; onBack: () => void }) {
  const path = `/fitness/partner/venues/${venue.id}/plans`
  const load = useCallback(() => api(path, plansSchema), [path])
  const { data, error, reload } = useLoad(load)
  const [editing, setEditing] = useState<PlanDto | 'new'>()
  if (editing) {
    const saved = async () => {
      await reload()
      setEditing(undefined)
    }
    return <PlanForm onBack={() => setEditing(undefined)} onSaved={saved} path={path} plan={editing === 'new' ? undefined : editing} />
  }
  return (
    <Page onBack={onBack} title="Plans">
      <Button label="Add a plan" onPress={() => setEditing('new')} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={CreditCard}>No plans yet. Customers can join once you add one.</Empty>}
      {data?.map((plan) => (
        <Box key={plan.id} onPress={() => setEditing(plan)}>
          <Row>
            <Fill>
              <Strong>{plan.name}</Strong>
            </Fill>
            {!plan.isActive && <Tag label="Not sold" />}
          </Row>
          <Text>{rupees(plan.pricePaise)} for {plural(plan.months, 'month')}{plan.joiningFeePaise ? ` + ${rupees(plan.joiningFeePaise)} joining fee` : ''}</Text>
          <Text size="caption" tone="muted">
            {plan.freezeDays ? `${plan.freezeDays} freeze days` : 'No freeze'} · {plan.includesClasses ? 'classes included' : 'gym only'} · {plan.refundUnused ? 'unused days refunded' : 'no refund after the start'}
          </Text>
        </Box>
      ))}
    </Page>
  )
}

function PlanForm({ plan, path, onBack, onSaved }: { plan: PlanDto | undefined; path: string; onBack: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(plan?.name ?? '')
  const [months, setMonths] = useState(String(plan?.months ?? 1))
  const [price, setPrice] = useState(plan ? inForm(plan.pricePaise) : '')
  const [fee, setFee] = useState(plan ? inForm(plan.joiningFeePaise) : '0')
  const [freezeDays, setFreeze] = useState(String(plan?.freezeDays ?? 0))
  const [on, setOn] = useState({ includesClasses: plan?.includesClasses ?? false, isActive: plan?.isActive ?? true, refundUnused: plan?.refundUnused ?? false })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const save = () =>
    run(async () => {
      const checked = planInputSchema.safeParse({
        ...on, freezeDays: toCount(freezeDays), joiningFeePaise: toPaise(fee.trim() || '0'), months: toCount(months), name, pricePaise: toPaise(price),
      })
      if (!checked.success) {
        const found = Object.fromEntries(checked.error.issues.map(({ path: at, message }) => [String(at[0]), message]))
        if (toPaise(price) === undefined) found.pricePaise = 'Enter an amount, such as 1499.'
        return setErrors(found)
      }
      try {
        await api(plan ? `${path}/${plan.id}` : path, planSchema, { body: checked.data, method: plan ? 'PUT' : 'POST' })
        await onSaved()
      } catch (e) {
        setErrors({ all: messageOf(e) })
      }
    })
  const error = (field: string) => (errors[field] ? { error: errors[field] } : {})
  const toggle = (key: keyof typeof on, label: string, note: string) => (
    <Row>
      <Fill>
        <Strong>{label}</Strong>
        <Text size="caption" tone="muted">{note}</Text>
      </Fill>
      <Toggle label={label} onChange={(value) => setOn((now) => ({ ...now, [key]: value }))} value={on[key]} />
    </Row>
  )
  return (
    <Page onBack={onBack} title={plan ? 'Change plan' : 'Add a plan'}>
      {plan && <Text tone="muted">Members keep the plan as they bought it. Changes are for new members.</Text>}
      <Input label="Name" maxLength={80} onChangeText={setName} placeholder="Quarterly" value={name} {...error('name')} />
      <Input keyboardType="number-pad" label="Months" maxLength={2} onChangeText={setMonths} value={months} {...error('months')} />
      <Input keyboardType="decimal-pad" label="Price for the whole period (₹)" maxLength={9} onChangeText={setPrice} value={price} {...error('pricePaise')} />
      <Input keyboardType="decimal-pad" label="Joining fee (₹), only for the first membership" maxLength={9} onChangeText={setFee} value={fee} {...error('joiningFeePaise')} />
      <Input keyboardType="number-pad" label="Days a member can freeze it" maxLength={3} onChangeText={setFreeze} value={freezeDays} {...error('freezeDays')} />
      <Box>
        {toggle('includesClasses', 'Includes group classes', 'Members book your classes without paying again.')}
        {toggle('refundUnused', 'Refund unused days', 'A member who stops early gets the unused days back.')}
        {toggle('isActive', 'On sale', 'Off: nobody new can buy it.')}
      </Box>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}

/* ---------- Earnings ---------- */

export function EarningsPage({ venue, onBack }: { venue: OwnedVenueDto; onBack: () => void }) {
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/earnings`, earningsSchema), [venue.id])
  const { data, error, reload } = useLoad(load)
  const line = (label: string, paise: number) => (
    <Row key={label}>
      <Fill>
        <Text tone="muted">{label}</Text>
      </Fill>
      <Strong>{rupees(paise)}</Strong>
    </Row>
  )
  return (
    <Page onBack={onBack} onRefresh={reload} title="Earnings">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && (
        <>
          <Box>
            <Text tone="muted">Due to you</Text>
            <Text size="title">{rupees(data.duePaise)}</Text>
            <Text size="caption" tone="muted">Infinity pays this to you by bank or UPI.</Text>
          </Box>
          <Box>
            {line('Classes', data.classesPaise)}
            {line('Day passes', data.dayPassesPaise)}
            {line('Memberships, months that are over', data.membershipsPaise)}
            {line(`Commission (now ${venue.commissionBps / 100}%)`, -data.commissionPaise)}
            {line('You earned', data.earnedPaise)}
            {line('Already paid to you', data.paidPaise)}
          </Box>
          {data.laterPaise > 0 && (
            <Text tone="muted">{rupees(data.laterPaise)} of memberships is earned in the coming months, one month at a time, before commission.</Text>
          )}
          {data.plans.length > 0 && (
            <>
              <Heading>Memberships by plan</Heading>
              <Box>
                {data.plans.map((plan) => (
                  <Row key={plan.name}>
                    <Fill>
                      <Strong>{plan.name}</Strong>
                      <Text size="caption" tone="muted">
                        {plan.sold} sold{plan.laterPaise ? ` · ${rupees(plan.laterPaise)} in the coming months` : ''}
                      </Text>
                    </Fill>
                    <Strong>{rupees(plan.earnedPaise)}</Strong>
                  </Row>
                ))}
                <Text size="caption" tone="muted">Before commission.</Text>
              </Box>
            </>
          )}
          <Heading>Payouts</Heading>
          {data.payouts.length === 0 && <Empty icon={Wallet}>No payouts yet.</Empty>}
          {data.payouts.map((payout) => (
            <Box key={payout.id}>
              <Row>
                <Fill>
                  <Strong>{rupees(payout.amountPaise)}</Strong>
                  <Text size="caption" tone="muted">Reference {payout.reference}</Text>
                </Fill>
                <Text size="caption" tone="muted">{showDay(dayOf(payout.createdAt))}</Text>
              </Row>
            </Box>
          ))}
        </>
      )}
    </Page>
  )
}

const reviewsSchema = z.array(reviewSchema)

export function ReviewsPage({ venue, onBack }: { venue: OwnedVenueDto; onBack: () => void }) {
  const load = useCallback(() => api(`/fitness/partner/venues/${venue.id}/reviews`, reviewsSchema), [venue.id])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} title="Ratings and reviews">
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={Star}>No ratings yet.</Empty>}
      {data?.map((review) => (
        <Box key={`${review.createdAt}-${review.customerName}`}>
          <Row>
            <Fill>
              <Strong>{review.customerName}</Strong>
            </Fill>
            <Stars value={review.rating} />
          </Row>
          {review.comment !== '' && <Text>{review.comment}</Text>}
          <Text size="caption" tone="muted">{showDay(dayOf(review.createdAt))}</Text>
        </Box>
      ))}
    </Page>
  )
}
