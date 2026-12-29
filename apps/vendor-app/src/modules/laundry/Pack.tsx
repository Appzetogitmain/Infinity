import { useState } from 'react'
import { partnerOrderSchema } from '@shared/contracts/laundry/partner'
import type { PartnerOrder } from '@shared/contracts/laundry/partner'
import { preferenceNames } from '@shared/contracts/laundry'
import { api } from '../../api'
import { Box, Button, Card, Choices, Fill, Input, Page, Row, Strong, Text } from '../../ui'
import { nextLabels } from './model'
import { Count, useAct, useBack } from './parts'
import type { Shop } from './parts'

type Line = { bag: number; packed: string; returned: string; missing: string }

/** Every piece that came in is in a bag, goes back as it came, or is written down as missing. The server counts again. */
export function PackPage({ shop, order, onDone, onBack }: { shop: Shop; order: PartnerOrder; onDone: (order: PartnerOrder) => void; onBack: () => void }) {
  const { act, busy } = useAct()
  useBack(onBack)
  const items = order.items.filter((item) => item.stage !== 'packed' && (!item.isAccepted || item.isChecked))
  const waiting = order.items.filter((item) => item.stage !== 'packed' && item.isAccepted && !item.isChecked)
  const [count, setCount] = useState(1)
  const [racks, setRacks] = useState<Record<number, string>>({})
  const [lines, setLines] = useState<Record<string, Line>>(() => Object.fromEntries(items.map((item) => [item.id, { bag: 0, missing: '0', packed: String(item.isAccepted ? item.received : 0), returned: String(item.isAccepted ? 0 : item.received) }])))
  const labels = nextLabels('R', count, order.bagList.map(({ code }) => code))
  const set = (id: string, change: Partial<Line>) => setLines((now) => ({ ...now, [id]: { ...now[id]!, ...change } }))
  const sumOf = ({ missing, packed, returned }: Line) => Number(packed || 0) + Number(returned || 0) + Number(missing || 0)
  const wrong = items.find((item) => sumOf(lines[item.id]!) !== item.received)
  const save = () =>
    void act(async () => {
      const bags = labels.map((code, bag) => ({
        code, items: items.filter((item) => Math.min(lines[item.id]!.bag, count - 1) === bag).map((item) => ({ itemId: item.id, missing: Number(lines[item.id]!.missing || 0), packed: Number(lines[item.id]!.packed || 0), returned: Number(lines[item.id]!.returned || 0) })), rack: racks[bag] ?? '',
      })).filter((bag) => bag.items.length > 0)
      onDone(await api(`${shop.path}/orders/${order.id}/pack`, partnerOrderSchema, { body: { bags }, method: 'POST' }))
    }, 'Packed. Write the labels on the bags.')
  return (
    <Page bar={<Button busy={busy} disabled={wrong !== undefined || !items.length} label={wrong ? 'The count is not right yet' : `Pack ${labels.length} ${labels.length === 1 ? 'bag' : 'bags'}`} onPress={save} />} onBack={onBack} title={`Pack #${order.number}`}>
      {order.preferences.length > 0 && <Box><Strong>The customer wants</Strong><Text>{order.preferences.map((id) => preferenceNames[id]).join(', ')}</Text></Box>}
      {order.found.length > 0 && <Box alert><Strong>Put this in too</Strong><Text>{`Found in the clothes: ${order.found.map(({ name }) => name).join(', ')}`}</Text></Box>}
      {waiting.length > 0 && <Box alert><Strong>Not in these bags</Strong><Text>{`${waiting.map(({ name }) => name).join(', ')}: still being worked on. The customer agreed to get it later.`}</Text></Box>}
      <Box>
        <Count label="Bags to give back" max={10} min={1} onChange={setCount} value={count} />
        {labels.map((code, bag) => <Row key={code}><Strong>{code}</Strong><Fill><Input autoCapitalize="characters" label="Rack, such as A-12" maxLength={20} onChangeText={(rack) => setRacks((now) => ({ ...now, [bag]: rack }))} value={racks[bag] ?? ''} /></Fill></Row>)}
      </Box>
      {items.map((item) => {
        const line = lines[item.id]!
        const isRight = sumOf(line) === item.received
        return (
          <Card key={item.id} title={`${item.name}${item.tag ? ` · ${item.tag}` : ''}`}>
            <Text tone={isRight ? 'success' : 'danger'}>{`${item.received} came in, ${sumOf(line)} counted`}</Text>
            {item.components.length > 0 && <Text size="caption">{`Belongs to it: ${item.components.map(({ count: many, name }) => `${name} x${many}`).join(', ')}`}</Text>}
            {!item.isAccepted && <Text size="caption" tone="muted">{`Goes back without work: ${item.refusal}`}</Text>}
            {labels.length > 1 && <Choices label="In which bag?" onPress={(bag) => set(item.id, { bag: Number(bag) })} options={labels.map((code, bag) => [String(bag), code] as const)} value={String(Math.min(line.bag, count - 1))} />}
            <Row>
              {([['packed', 'Done'], ['returned', 'Not done'], ['missing', 'Missing']] as const).map(([key, label]) => <Fill key={key}><Input keyboardType="number-pad" label={label} maxLength={4} onChangeText={(text) => set(item.id, { [key]: text.replace(/\D/g, '') })} value={line[key]} /></Fill>)}
            </Row>
          </Card>
        )
      })}
      <Text size="caption" tone="muted">Something that is missing opens a case. Search the machines, the racks and other bags first.</Text>
    </Page>
  )
}
