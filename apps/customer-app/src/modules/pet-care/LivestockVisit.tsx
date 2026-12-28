import { useCallback, useEffect, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { farmVisitSchema } from '@shared/contracts/pet-care/livestock'
import type { FarmVisitDto, TreatmentDto } from '@shared/contracts/pet-care/livestock'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Helpline, PriceLines, herdWords, stateWords, visitName, whenWords } from './LivestockParts'
import type { Again } from './LivestockParts'
import { bookingStep, showClock, showDay, showTime, today } from './model'
import { Body, Btn, CancelSheet, Failed, Header, Loading, Photo, Photos, SectionHead, Stars, StatusPill, TextLink, Timeline, Words, box, icons, k, text } from './parts'
import { CancelNote, MoneyLines, PaySheet, ProblemSheet, ReviewSheet } from './sheets'

const steps = ['Asked', 'Confirmed', 'The vet is there', 'Treatment', 'Finished'] as const
const reasons = ['The animals are better', 'My plans changed', 'I found another vet', 'I asked by mistake', 'Another reason'] as const

/** One farm visit, from the request to the end of the waiting periods. */
export function FarmVisit({ id, user, onBack, onChanged, onAgain }: { id: string; user: User; onBack: () => void; onChanged: () => Promise<unknown>; onAgain: (again: Again) => void }) {
  const path = `/pet-care/farm-visits/${id}`
  const load = useCallback(() => api(path, farmVisitSchema), [path])
  const { data: visit, error, reload } = useLoad(load, 12_000)
  const [sheet, setSheet] = useState<'pay' | 'cancel' | 'review' | 'problem'>()
  const refresh = () => Promise.all([reload(), onChanged()])
  const close = () => setSheet(undefined)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  if (!visit) return <><Header onBack={onBack} title="Farm visit" />{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</>

  const { status, provider, herd } = visit
  const step = bookingStep(status)
  const isOver = step === -1
  const isDone = status === 'completed'
  return (
    <>
      <Header onBack={onBack} title="Farm visit" />
      <Body>
        {visit.isOutbreak && !isDone && <Helpline />}
        <View style={box.card}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{whenWords(visit)}</Words>
            <StatusPill label={stateWords[status].label} tone={stateWords[status].tone} />
          </View>
          <Words>{visitName(visit)} at {herd.farmName}</Words>
          {visit.isUrgent && <Words>Marked as urgent</Words>}
          {visit.replyBy && <Words>{provider.name} answers before {showTime(visit.replyBy)}. If not, the request ends by itself and costs nothing.</Words>}
          {status === 'confirmed' && visit.startsAt !== null && now > Date.parse(visit.startsAt) + 30 * 60_000 && <Words>Did nobody come yet? Please call first: at a farm the vet may have no network to say that they are there. If nobody comes, cancelling gives everything back from 12 hours after this time on.</Words>}
          {status === 'confirmed' && <Words>The way takes about {visit.travelMinutes} minutes.</Words>}
          {visit.refusalReason && <Words>{visit.refusalReason === 'not_safe' ? 'The visit was not safe. The visit and travel fees are kept.' : 'The vet could not help here. You get everything back.'}</Words>}
          {status === 'no_show' && <Words>The vet was there and found nobody. The visit and travel fees are kept.</Words>}
          {visit.cancelReason !== '' && <Words>{visit.cancelReason}</Words>}
          {!isOver && <Timeline names={steps} step={step} />}
          {isOver && <Btn label="Ask another vet" onPress={() => onAgain({ isSameVet: false, visit })} />}
        </View>

        <Waiting visit={visit} />

        {isDone && (
          <View style={box.card}>
            <Words style={text.strong}>{visit.followUpOn ? `Next visit: ${showDay(visit.followUpOn)}` : 'Do you need the vet again?'}</Words>
            <Words>The same vet and the same animals are filled in for you.</Words>
            <Btn label="Ask for the next visit" onPress={() => onAgain({ isSameVet: true, visit })} />
          </View>
        )}

        <View style={box.card}>
          <View style={box.row}>
            <Photo icon={icons.paw} style={styles.photo} uri={provider.image} />
            <View style={box.fill}>
              <Words style={text.strong}>{provider.name}</Words>
              <Words>{provider.vetName}, registration {provider.registrationNumber}</Words>
              <Words>{[provider.area, provider.city].filter(Boolean).join(', ')}</Words>
            </View>
          </View>
          {!isOver && <Btn icon={icons.phone} label="Call" onPress={() => void Linking.openURL(`tel:+91${provider.phone}`).catch(() => undefined)} tone="plain" />}
          {visit.address && <Words>The vet comes to: {visit.address.line}, {visit.address.city}</Words>}
        </View>

        <View style={box.card}>
          <PriceLines count={herd.count} price={visit} />
          <MoneyLines money={visit} />
          {visit.canPayOnline && <Btn icon={icons.wallet} label={`Pay ${rupees(visit.duePaise)}`} onPress={() => setSheet('pay')} />}
          {visit.canPayOnline && <Words style={text.small}>Or pay in cash at the visit.</Words>}
          {status === 'requested' && <Words style={text.small}>You pay after the vet has confirmed.</Words>}
        </View>

        {(visit.notes.length > 0 || isDone) && <SectionHead title="Treatment" />}
        {isDone && visit.notes.length === 0 && <Words>No treatment has arrived yet. The vet may still send notes when there is network.</Words>}
        {visit.notes.map((note) => <Treatment key={note.id} note={note} poultry={herd.animal === 'poultry'} />)}
        {visit.advice !== '' && <View style={box.card}><Words style={text.strong}>Advice of the vet</Words><Words>{visit.advice}</Words></View>}
        {isDone && (visit.review
          ? <View style={box.card}><Words style={text.strong}>Your review</Words><Stars value={visit.review.rating} />{visit.review.comment !== '' && <Words>{visit.review.comment}</Words>}</View>
          : <Btn icon={icons.star} label="Rate this visit" onPress={() => setSheet('review')} tone="plain" />)}

        <View style={box.card}>
          <Words style={text.strong}>What you wrote</Words>
          <Words>{herdWords(herd)}{herd.tags.length > 0 ? `, tags ${herd.tags.join(', ')}` : ''}</Words>
          {visit.problem !== '' && <Words>{visit.problem}</Words>}
          <Photos photos={visit.photos} />
        </View>
        {visit.canCancel && <CancelNote paidPaise={visit.paidOnlinePaise + visit.paidCashPaise} refundPaise={visit.cancelRefundPaise} />}
        {visit.canCancel && <Btn label="Cancel this visit" onPress={() => setSheet('cancel')} tone="danger" />}
        {status !== 'requested' && status !== 'declined' && <View style={styles.center}><TextLink label="Report a problem" onPress={() => setSheet('problem')} tint={k.danger} /></View>}
      </Body>
      {sheet === 'pay' && <PaySheet duePaise={visit.duePaise} onClose={close} onDone={refresh} orderId={id} user={user} />}
      {sheet === 'cancel' && (
        <CancelSheet label="Cancel visit" onCancel={async (reason) => {
          await api(`${path}/cancel`, farmVisitSchema, { body: { reason }, method: 'POST' })
          await refresh()
        }} onClose={close} reasons={reasons} />
      )}
      {sheet === 'review' && <ReviewSheet name={provider.name} onClose={close} onDone={refresh} path={path} />}
      {sheet === 'problem' && <ProblemSheet onClose={close} onDone={refresh} orderId={id} />}
    </>
  )
}

/** People drink this milk and eat this meat, so it stands above the treatment and in the plainest words. */
function Waiting({ visit: { milkUntil, meatUntil, herd, notes } }: { visit: FarmVisitDto }) {
  const now = today()
  const lines = [
    ...(milkUntil && milkUntil >= now ? [`No ${herd.animal === 'poultry' ? 'eggs' : 'milk'} for sale until ${showDay(milkUntil)}`] : []),
    ...(meatUntil && meatUntil >= now ? [`No meat for sale until ${showDay(meatUntil)}`] : []),
  ]
  if (!lines.length) return milkUntil || meatUntil ? <View style={box.card}><Words style={text.strong}>The waiting period is over</Words></View> : null
  const treated = notes.filter(({ medicine }) => [medicine?.milkUntil, medicine?.meatUntil].some((day) => day && day >= now)).map(({ animal }) => animal)
  return (
    <View accessibilityRole="alert" style={styles.waiting}>
      {lines.map((line) => <Words key={line} style={styles.big}>{line}</Words>)}
      <Words>{treated.includes('') ? 'For the whole group. ' : `For ${[...new Set(treated)].join(', ')}. `}The medicine is still in it. This day counts too, and it is not for your own family either.</Words>
    </View>
  )
}

const Treatment = ({ note: { animal, finding, treatment, medicine, vetName, madeAt }, poultry }: { note: TreatmentDto; poultry: boolean }) => (
  <View style={box.card}>
    <Words style={text.strong}>{animal || 'The whole group'}</Words>
    {finding !== '' && <Words>{finding}</Words>}
    {treatment !== '' && <Words>{treatment}</Words>}
    {medicine && <Words style={text.strong}>{medicine.name}, {medicine.dose}{medicine.courseDays > 1 ? `, for ${medicine.courseDays} days` : ''}</Words>}
    {medicine && (medicine.milkUntil || medicine.meatUntil ? (
      <Words>{[medicine.milkUntil && `${poultry ? 'Eggs' : 'Milk'}: not until ${showDay(medicine.milkUntil)}`, medicine.meatUntil && `Meat: not until ${showDay(medicine.meatUntil)}`].filter(Boolean).join(' · ')}</Words>
    ) : <Words>No waiting period for milk, eggs or meat</Words>)}
    <Words style={text.small}>{vetName}, {showDay(today(new Date(madeAt)))}, {showClock(madeAt)}</Words>
  </View>
)

const styles = StyleSheet.create({
  photo: { borderRadius: 14, height: 52, width: 52 },
  center: { alignItems: 'center' },
  waiting: { backgroundColor: k.dangerTint, borderColor: k.danger, borderRadius: 18, borderWidth: 1, gap: 8, padding: 14 },
  big: { color: k.danger, fontSize: 17, fontWeight: '700', lineHeight: 23 },
})
