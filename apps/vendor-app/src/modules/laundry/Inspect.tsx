import { useCallback, useState } from 'react'
import { linePrice, rateSchema, services, unitNames } from '@shared/contracts/laundry'
import type { RateDto, ServiceId, Unit, Window } from '@shared/contracts/laundry'
import { inspectSchema, partnerOrderSchema } from '@shared/contracts/laundry/partner'
import type { PartnerOrder } from '@shared/contracts/laundry/partner'
import { z } from 'zod'
import { api } from '../../api'
import { Box, Button, Card, Choices, Input, Link, Page, Row, Fill, Strong, Text, Toggle } from '../../ui'
import { useLoad } from '../../useLoad'
import { fromQuantity, inForm, rupees, toPaise, toQuantity } from './model'
import { PhotoLine, WindowChoice, useAct, useBack } from './parts'
import type { Shop } from './parts'

const ratesSchema = z.array(rateSchema)
type Draft = {
  key: string
  itemId: string | null
  rateId: string | null
  service: ServiceId
  name: string
  unit: Unit
  /** The price that was agreed for one unit. */
  pricePaise: number
  quantity: string
  gross: string
  tare: string
  pieces: string
  price: string
  tag: string
  color: string
  material: string
  condition: string
  photos: string[]
  parts: string
  isAccepted: boolean
  refusal: string
  bagCode: string
}

/** "Laces x2, insoles x2" → what belongs to a pair or a dress, so nothing is missing when it is packed. */
export const partsOf = (text: string) =>
  text.split(',').map((one) => one.trim()).filter(Boolean).map((one) => {
    const found = /^(.*?)(?:\s*[x×]\s*(\d{1,2}))?$/i.exec(one)
    return { count: Number(found?.[2] ?? 1) || 1, name: (found?.[1] ?? one).trim() || one }
  })

const draftOf = (item: PartnerOrder['items'][number]): Draft => ({
  bagCode: item.bagCode, color: item.color, condition: item.condition, gross: '', isAccepted: item.isAccepted, itemId: item.id, key: item.id, material: item.material, name: item.name, parts: item.components.map(({ count, name }) => (count > 1 ? `${name} x${count}` : name)).join(', '),
  photos: item.photos, pieces: item.received ? String(item.received) : ['kg', 'bag', 'sqft'].includes(item.unit) ? '' : fromQuantity(item.accepted ?? item.declared), price: item.unit === 'quote' && item.accepted !== null ? inForm(item.pricePaise) : '', pricePaise: item.pricePaise,
  quantity: fromQuantity(item.accepted ?? item.declared), rateId: item.rateId, refusal: item.refusal, service: item.service, tag: item.tag, tare: '', unit: item.unit,
})

/** What came in: weight, pieces, tags and marks. The customer sees every difference and says yes before the work starts. */
export function InspectPage({ shop, order, onDone, onBack }: { shop: Shop; order: PartnerOrder; onDone: (order: PartnerOrder) => void; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const [drafts, setDrafts] = useState(() => order.items.map(draftOf))
  const [reason, setReason] = useState('')
  const [risk, setRisk] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [due, setDue] = useState<Window>()
  const [isLater, setLater] = useState(false)
  const [isAdding, setAdding] = useState(false)
  const loadRates = useCallback(() => api(`${shop.path}/rates`, ratesSchema), [shop.path])
  const { data: rates } = useLoad(loadRates, 0, `laundry:rates:${shop.id}`)
  const isVisit = order.kind === 'visit'
  const bags = order.bagList.filter(({ holder, kind }) => kind === 'in' && holder === 'shop').map(({ code }) => [code, code] as const)
  const set = (key: string, change: Partial<Draft>) => setDrafts((now) => now.map((one) => (one.key === key ? { ...one, ...change } : one)))
  const correction = order.quotes[0]?.status === 'superseded' ? order.quotes[0].answer : ''

  const send = () =>
    void act(async () => {
      const items = drafts.map((one) => {
        const gross = one.gross.trim() ? toQuantity(one.gross, 'kg') : null
        const tare = one.tare.trim() ? toQuantity(one.tare, 'kg') : 0
        const quantity = one.unit === 'kg' && gross ? gross - (tare ?? 0) : toQuantity(one.quantity || '0', one.unit)
        const quotePaise = one.unit === 'quote' || !one.rateId ? (one.price.trim() ? toPaise(one.price) : null) : null
        const pieces = /^\d{0,4}$/.test(one.pieces.trim()) ? Number(one.pieces || '0') : undefined
        if (gross === undefined || tare === undefined || quantity === undefined || quotePaise === undefined || pieces === undefined) throw new Error(`${one.name}: please check the numbers.`)
        if (!isVisit && one.isAccepted && !pieces) throw new Error(`${one.name}: count the pieces. They are counted again when you pack.`)
        return {
          bagCode: one.bagCode, color: one.color, components: partsOf(one.parts), condition: one.condition, grossGrams: gross, isAccepted: one.isAccepted, itemId: one.itemId, material: one.material, name: one.name, photos: one.photos, pieces, quantity, quotePaise, rateId: one.rateId,
          refusal: one.refusal, service: one.service, tag: one.tag, tareGrams: tare,
        }
      })
      const body = inspectSchema.parse({ due: isLater ? (due ?? null) : null, items, photos, reason, risk })
      onDone(await api(`${shop.path}/orders/${order.id}/inspect`, partnerOrderSchema, { body, method: 'POST' }))
    })
  const add = (rate: RateDto) => {
    setDrafts((now) => [...now, { bagCode: '', color: '', condition: '', gross: '', isAccepted: true, itemId: null, key: `new-${now.length}-${rate.id}`, material: '', name: rate.name, parts: '', photos: [], pieces: '1', price: '', pricePaise: rate.pricePaise, quantity: rate.unit === 'kg' ? '' : '1', rateId: rate.id, refusal: '', service: rate.service, tag: '', tare: '', unit: rate.unit }])
    setAdding(false)
  }

  return (
    <Page bar={<Button busy={busy} label="Send the final price" onPress={send} />} onBack={onBack} title={isVisit ? 'Check the work' : `Inspect #${order.number}`}>
      {correction !== '' && <Box alert><Strong>The customer asks to check again</Strong><Text>{correction}</Text></Box>}
      {order.note !== '' && <Box><Strong>Note of the customer</Strong><Text>{order.note}</Text></Box>}
      {drafts.map((one) => {
        const isKilos = one.unit === 'kg'
        const net = isKilos && one.gross.trim() ? (toQuantity(one.gross, 'kg') ?? 0) - (toQuantity(one.tare || '0', 'kg') ?? 0) : undefined
        const quantity = net ?? toQuantity(one.quantity || '0', one.unit) ?? 0
        return (
          <Card key={one.key} title={`${one.name}${one.itemId ? '' : ' (new)'}`} {...(one.itemId ? {} : { action: 'Remove', onAction: () => setDrafts((now) => now.filter(({ key }) => key !== one.key)) })}>
            <Text size="caption" tone="muted">{services[one.service].name}</Text>
            <Row><Fill><Strong>{isVisit ? 'We can do this' : 'It can be done safely'}</Strong></Fill><Toggle label={`${one.name} can be done`} onChange={(isAccepted) => set(one.key, { isAccepted })} value={one.isAccepted} /></Row>
            {!one.isAccepted && <Input label="Why not? The customer reads this" maxLength={200} onChangeText={(refusal) => set(one.key, { refusal })} value={one.refusal} />}
            {one.isAccepted && isKilos && (
              <>
                <Row>
                  <Fill><Input keyboardType="decimal-pad" label="Scale with the bag (kg)" maxLength={7} onChangeText={(gross) => set(one.key, { gross })} value={one.gross} /></Fill>
                  <Fill><Input keyboardType="decimal-pad" label="Empty bag (kg)" maxLength={6} onChangeText={(tare) => set(one.key, { tare })} value={one.tare} /></Fill>
                </Row>
                {net === undefined ? <Input keyboardType="decimal-pad" label="Or the net weight (kg)" maxLength={7} onChangeText={(text) => set(one.key, { quantity: text })} value={one.quantity} /> : <Text tone={net > 0 ? 'success' : 'danger'}>{`Net weight ${fromQuantity(net)} kg`}</Text>}
                <Text size="caption" tone="muted">Take out what has its own price, such as a blazer. Nothing is charged twice.</Text>
              </>
            )}
            {one.isAccepted && !isKilos && one.unit !== 'quote' && <Input keyboardType="decimal-pad" label={`How many? (${unitNames[one.unit]})`} maxLength={7} onChangeText={(text) => set(one.key, { quantity: text, ...(one.unit === 'sqft' ? {} : { pieces: text }) })} value={one.quantity} />}
            {one.isAccepted && (one.unit === 'quote' || !one.rateId) && <Input keyboardType="decimal-pad" label="Your price (₹)" maxLength={9} onChangeText={(price) => set(one.key, { price })} value={one.price} />}
            {!isVisit && (isKilos || one.unit === 'bag' || one.unit === 'sqft' || !one.isAccepted) && <Input keyboardType="number-pad" label="How many pieces are in it?" maxLength={4} onChangeText={(pieces) => set(one.key, { pieces })} value={one.pieces} />}
            {one.isAccepted && one.unit !== 'quote' && one.rateId && !order.isExpress && quantity > 0 && <Text size="caption">{`${rupees(linePrice({ expressPaise: 0, minimum: 0, pricePaise: one.pricePaise, unit: one.unit }, quantity))} at the agreed price`}</Text>}
            {!isVisit && services[one.service].isTagged && <Input autoCapitalize="characters" label="Tag on this item, such as G003" maxLength={20} onChangeText={(tag) => set(one.key, { tag: tag.toUpperCase() })} value={one.tag} />}
            {!isVisit && bags.length > 1 && <Choices label="From which bag?" onPress={(bagCode) => set(one.key, { bagCode })} options={bags} value={one.bagCode} />}
            <Input label="Marks you see now: stains, tears, loose buttons" maxLength={300} multiline onChangeText={(condition) => set(one.key, { condition })} value={one.condition} />
            {services[one.service].isTagged && (
              <Row>
                <Fill><Input label="Colour" maxLength={30} onChangeText={(color) => set(one.key, { color })} value={one.color} /></Fill>
                <Fill><Input label="Material" maxLength={40} onChangeText={(material) => set(one.key, { material })} value={one.material} /></Fill>
              </Row>
            )}
            {['shoe_cleaning', 'bag_cleaning', 'wedding_dress', 'premium_care', 'tailoring'].includes(one.service) && <Input label="Loose parts, such as: laces x2, insoles x2" maxLength={200} onChangeText={(parts) => set(one.key, { parts })} value={one.parts} />}
            <PhotoLine label="Add a photo of it" onChange={(list) => set(one.key, { photos: list })} photos={one.photos} />
          </Card>
        )
      })}
      {isAdding ? (
        <Card action="Close" onAction={() => setAdding(false)} title="What did you find?">
          {(rates ?? []).filter(({ isActive }) => isActive).map((rate) => <Link key={rate.id} label={`${services[rate.service].name}: ${rate.name}`} onPress={() => add(rate)} />)}
        </Card>
      ) : <Link label="Add something that is not in the order" onPress={() => setAdding(true)} />}
      <Card title="For the customer">
        <Input label="Why is it different? (optional)" maxLength={300} multiline onChangeText={setReason} value={reason} />
        <Input label="A risk they should know, such as colour that may fade" maxLength={300} multiline onChangeText={setRisk} value={risk} />
        <PhotoLine label="Add a photo of the scale or the work" onChange={setPhotos} photos={photos} />
        <Row><Fill><Strong>It takes longer than we said</Strong></Fill><Toggle label="It takes longer" onChange={setLater} value={isLater} /></Row>
        {isLater && <WindowChoice label="Ready on" onChange={setDue} shop={shop} value={due} />}
      </Card>
      <Text size="caption" tone="muted">If the work is the same and the price did not go up, the first agreement counts. In all other cases the customer is asked, and nothing starts before a yes.</Text>
    </Page>
  )
}
