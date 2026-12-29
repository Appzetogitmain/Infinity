import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { claimProblems, claimSchema, problemNames } from '@shared/contracts/laundry'
import type { ClaimDto, OrderDto } from '@shared/contracts/laundry'
import { z } from 'zod'
import { api } from '../../api'
import { rupees, showDate } from '../../kit/format'
import { Failed, Field, Header, Notice, Option, Press, Sheet, SkeletonList, TextLink, Words, box, icons, text } from '../../kit/parts'
import { useLoad } from '../../kit/useLoad'
import { Button } from '../../ui'
import { Photos, Tag } from './parts'
import { useAction, useLaundry } from './store'

/** Tells our team what is wrong. An item does not have to be named: people do not always know which one it was. */
export function ReportSheet({ order, onDone, onClose }: { order: OrderDto; onDone: () => Promise<void>; onClose: () => void }) {
  const { busy, error, run } = useAction()
  const [problem, setProblem] = useState<ClaimDto['problem']>()
  const [itemIds, setItemIds] = useState<string[]>([])
  const [details, setDetails] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [made, setMade] = useState<ClaimDto>()
  const send = () =>
    void run(async () => {
      setMade(await api(`/laundry/orders/${order.id}/claims`, claimSchema, { body: { details: details.trim(), itemIds, photos, problem }, method: 'POST' }))
      await onDone()
    })
  if (made) {
    return (
      <Sheet footer={<Button icon={icons.check} label="Close" onPress={onClose} />} onClose={onClose} title="We are on it">
        <Words style={text.title}>{`Case ${made.number}`}</Words>
        <Words>{`You hear from us by ${showDate(made.nextUpdateAt)}. Keep the item and its label as they are, and do not wash it.`}</Words>
        {made.problem === 'wrong_item' || made.problem === 'extra' ? <Words>Please keep what is not yours separate. We collect it. Never exchange it with someone else yourself.</Words> : null}
      </Sheet>
    )
  }
  return (
    <Sheet footer={<Button busy={busy} disabled={!problem || details.trim().length < 5} label="Send the report" onPress={send} />} onClose={onClose} title="What is wrong?">
      <View accessibilityRole="radiogroup">{claimProblems.map((one) => <Option key={one} label={problemNames[one]} on={problem === one} onPress={() => setProblem(one)} role="radio" />)}</View>
      <Words style={text.strong}>Which items? (optional)</Words>
      {order.items.map((item) => <Option key={item.id} label={[item.name, item.tag].filter(Boolean).join(' · ')} on={itemIds.includes(item.id)} onPress={() => setItemIds((now) => (now.includes(item.id) ? now.filter((one) => one !== item.id) : [...now, item.id]))} role="checkbox" />)}
      <Field label="What happened?" maxLength={1000} multiline onChangeText={setDetails} value={details} />
      <Photos label="Photos" onChange={setPhotos} photos={photos} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

const stateNames: Record<ClaimDto['status'], string> = { checking: 'Being checked', closed: 'Closed', decided: 'Decided', open: 'Received' }
const decisionNames: Record<Exclude<ClaimDto['decision'], ''>, string> = { compensation: 'Compensation', correction: 'Corrected', refund: 'Money back', rejected: 'Not accepted', return: 'Brought back to you', rewash: 'Done again, free of charge' }

/** One more look at a decided case. The first decision stays readable. */
function ReviewSheet({ claim, onDone, onClose }: { claim: ClaimDto; onDone: () => Promise<void>; onClose: () => void }) {
  const { busy, error, run } = useAction()
  const [reason, setReason] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const send = () =>
    void run(async () => {
      await api(`/laundry/claims/${claim.id}/review`, claimSchema, { body: { photos, reason: reason.trim() }, method: 'POST' })
      await onDone()
    }).then((worked) => worked && onClose())
  return (
    <Sheet footer={<Button busy={busy} disabled={reason.trim().length < 5} label="Ask for a second look" onPress={send} />} onClose={onClose} title={`Case ${claim.number}`}>
      <Words>You can ask once. What you already got back stays yours.</Words>
      <Field label="What did we miss?" maxLength={1000} multiline onChangeText={setReason} value={reason} />
      <Photos label="New photos" onChange={setPhotos} photos={photos} />
      {error !== '' && <Words style={text.error}>{error}</Words>}
    </Sheet>
  )
}

export function ClaimCard({ claim, onPress, onDone }: { claim: ClaimDto; onPress?: () => void; onDone: () => Promise<void> }) {
  const [isAsking, setAsking] = useState(false)
  const isOpen = claim.status === 'open' || claim.status === 'checking'
  // The link and its sheet are not inside the part that opens the order: a tap there would open it too.
  return (
    <View style={box.card}>
      <Press disabled={!onPress} onPress={onPress} style={styles.words}>
        <View style={box.between}><Words style={[text.strong, box.fill]}>{problemNames[claim.problem]}</Words><Tag label={stateNames[claim.status]} tone={isOpen ? 'warn' : 'good'} /></View>
        <Words style={text.small}>{`Case ${claim.number} · order #${claim.orderNumber}${claim.reviewOf ? ` · second look at ${claim.reviewOf}` : ''}`}</Words>
        <Words>{claim.details}</Words>
        {claim.shopAnswer !== '' && <Words>{`The shop: ${claim.shopAnswer}`}</Words>}
        {claim.decision !== '' && <Words style={text.strong}>{`${decisionNames[claim.decision]}${claim.refundPaise ? `: ${rupees(claim.refundPaise)} to your wallet` : ''}`}</Words>}
        {claim.decisionNote !== '' && <Words>{claim.decisionNote}</Words>}
        {isOpen && <Words style={text.small}>{`Next answer by ${showDate(claim.nextUpdateAt)}`}</Words>}
      </Press>
      {claim.canReview && <TextLink label="I do not agree: look again" onPress={() => setAsking(true)} />}
      {isAsking && <ReviewSheet claim={claim} onClose={() => setAsking(false)} onDone={onDone} />}
    </View>
  )
}

const listSchema = z.array(claimSchema)
const fetchClaims = () => api('/laundry/claims', listSchema)
export function ClaimsPage() {
  const { back, open } = useLaundry()
  const { data, error, reload } = useLoad(fetchClaims, 30_000, 'laundry-claims')
  return (
    <View style={box.fill}>
      <Header onBack={back} title="My reports" />
      <ScrollView contentContainerStyle={box.content}>
        {!data ? (error ? <Failed error={error} onRetry={() => void reload()} /> : <SkeletonList heights={[110, 110]} />)
          : data.length ? data.map((claim) => <ClaimCard claim={claim} key={claim.id} onDone={reload} onPress={() => open({ id: claim.orderId, name: 'order' })} />)
            : <Notice body="If something is wrong with an order, open it and tap Report a problem." icon={icons.receipt} title="No reports" />}
      </ScrollView>
    </View>
  )
}
const styles = StyleSheet.create({ words: { gap: 6 } })
