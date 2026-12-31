import { useState } from 'react'
import { Alert } from 'react-native'
import { Percent } from 'lucide-react-native'
import { z } from 'zod'
import { b2bPromotionInputSchema, b2bPromotionSchema } from '@shared/contracts/b2b'
import type { B2bPromotion } from '@shared/contracts/b2b'
import { api } from '../../api'
import { Box, Button, Card, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Strong, Tag, Text, Toggle } from '../../ui'
import { useLoad } from '../../useLoad'
import { dayAfter, problemsOf, rupees, showDay, toCount, toPaise, toRupees } from './model'
import { path, useAct, useBack } from './parts'

const fetchOffers = () => api(`${path}/offers`, z.array(b2bPromotionSchema))
function stateOf({ isActive, startsOn, endsOn }: B2bPromotion) {
  const today = dayAfter(0)
  if (!isActive) return ['Off', 'neutral'] as const
  if (endsOn < today) return ['Over', 'neutral'] as const
  return startsOn > today ? (['Later', 'warning'] as const) : (['Running', 'success'] as const)
}

/** The supplier's own discounts for buyers. The best one counts by itself, without a code. */
export function OffersPage({ onBack }: { onBack: () => void }) {
  const { data, error, reload } = useLoad(fetchOffers, 0, 'b2b-offers')
  const [open, setOpen] = useState<B2bPromotion | 'new'>()
  const { act, busy } = useAct()
  useBack(() => (open ? setOpen(undefined) : onBack()))
  if (open) return <OfferForm offer={open === 'new' ? undefined : open} onBack={() => setOpen(undefined)} onSaved={() => { setOpen(undefined); void reload() }} />
  const remove = ({ id, title }: B2bPromotion) =>
    Alert.alert(`Remove ${title}?`, 'Orders that got it keep it.', [
      { style: 'cancel', text: 'Keep' },
      { onPress: () => void act(() => api(`${path}/offers/${id}`, z.null(), { method: 'DELETE' }), 'Removed.').then(reload), style: 'destructive', text: 'Remove' },
    ])
  return (
    <Page onBack={onBack} onRefresh={reload} title="Offers for buyers">
      <Button icon={Percent} label="Add offer" onPress={() => setOpen('new')} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && !data.length && <Empty icon={Percent}>Give buyers a discount on your goods. You pay for it, not Infinity.</Empty>}
      {data?.map((offer) => {
        const [label, tone] = stateOf(offer)
        return (
          <Box key={offer.id}>
            <Row><Fill><Strong>{offer.title}</Strong></Fill><Tag label={label} tone={tone} /></Row>
            <Text>{`${offer.percent}% off${offer.minOrderPaise ? ` from ${rupees(offer.minOrderPaise)}` : ''}${offer.maxDiscountPaise === null ? '' : `, up to ${rupees(offer.maxDiscountPaise)}`}`}</Text>
            <Row>
              <Fill><Text tone="muted">{`${showDay(offer.startsOn)} to ${showDay(offer.endsOn)}`}</Text></Fill>
              <Link label="Edit" onPress={() => setOpen(offer)} />
              <Link danger disabled={busy} label="Remove" onPress={() => remove(offer)} />
            </Row>
          </Box>
        )
      })}
    </Page>
  )
}

const lengths = ['7', '15', '30', '90'] as const

function OfferForm({ offer, onBack, onSaved }: { offer: B2bPromotion | undefined; onBack: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(offer?.title ?? '')
  const [percent, setPercent] = useState(offer ? String(offer.percent) : '')
  const [least, setLeast] = useState(offer?.minOrderPaise ? toRupees(offer.minOrderPaise) : '')
  const [most, setMost] = useState(offer?.maxDiscountPaise ? toRupees(offer.maxDiscountPaise) : '')
  // An offer that is there keeps its days until others are chosen.
  const [days, setDays] = useState<(typeof lengths)[number] | undefined>(offer ? undefined : '30')
  const [isActive, setActive] = useState(offer?.isActive ?? true)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const { act, busy } = useAct()
  const save = async () => {
    const checked = b2bPromotionInputSchema.safeParse({
      endsOn: days ? dayAfter(Number(days) - 1) : offer?.endsOn,
      isActive,
      maxDiscountPaise: most.trim() ? toPaise(most) : null,
      minOrderPaise: least.trim() ? toPaise(least) : 0,
      percent: toCount(percent),
      startsOn: days ? dayAfter(0) : offer?.startsOn,
      title,
    })
    setProblems(checked.success ? {} : problemsOf(checked.error.issues))
    if (!checked.success) return
    const worked = await act(() => api(offer ? `${path}/offers/${offer.id}` : `${path}/offers`, b2bPromotionSchema, { body: checked.data, method: offer ? 'PUT' : 'POST' }), 'Saved.')
    if (worked) onSaved()
  }
  return (
    <Page bar={<Button busy={busy} label="Save offer" onPress={() => void save()} />} onBack={onBack} title={offer ? 'Edit offer' : 'New offer'}>
      <Card title="Offer">
        <Input error={problems.title} label="Title, buyers see it" maxLength={60} onChangeText={setTitle} value={title} />
        <Input error={problems.percent} keyboardType="number-pad" label="Discount in percent, before GST" maxLength={2} onChangeText={setPercent} value={percent} />
        <Input error={problems.minOrderPaise} keyboardType="decimal-pad" label="For orders from (₹, optional)" maxLength={12} onChangeText={setLeast} value={least} />
        <Input error={problems.maxDiscountPaise} keyboardType="decimal-pad" label="Largest discount (₹, optional)" maxLength={12} onChangeText={setMost} value={most} />
        {offer && !days && <Text tone="muted">{`Runs ${showDay(offer.startsOn)} to ${showDay(offer.endsOn)}. Choose below to start again from today.`}</Text>}
        <Choices label="Runs from today for" onPress={setDays} options={lengths.map((one) => [one, `${one} days`] as const)} value={days} />
        <Row><Fill><Strong>Offer is on</Strong></Fill><Toggle label="Offer is on" onChange={setActive} value={isActive} /></Row>
      </Card>
    </Page>
  )
}
