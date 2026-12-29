import { useState } from 'react'
import { Image, Linking, ScrollView, View } from 'react-native'
import { quantityText } from '@shared/contracts/laundry'
import type { OrderDto, QuoteDto } from '@shared/contracts/laundry'
import { photoUrl } from '../../api'
import { rupees } from '../../kit/format'
import { Field, Sheet, TextLink, Words, box, icons, text } from '../../kit/parts'
import { Button, Label, color, themed } from '../../ui'
import { changesIn, windowText } from './model'

type Answer = 'approve' | 'correct' | 'reject'

/** The final price: what is different, why, and what is still to pay. Silence is never a yes. */
export function QuoteCard({ order, quote, today, busy, onAnswer }: { order: OrderDto; quote: QuoteDto; today: string; busy: boolean; onAnswer: (answer: Answer, note: string) => Promise<boolean> }) {
  const [asking, setAsking] = useState<'correct' | 'reject'>()
  const [note, setNote] = useState('')
  const changes = changesIn(quote.lines)
  const by = quote.totalPaise - quote.oldPaise
  const paid = order.paidPaise - order.refundPaise
  const isLater = quote.dueAt > order.dueAt
  return (
    <View style={[box.card, styles.card]}>
      <Words style={text.title}>Please look at the final price</Words>
      {quote.reason !== '' && <Words>{quote.reason}</Words>}
      {(changes.length ? changes : quote.lines).map((line) => (
        <View key={line.itemId} style={styles.line}>
          <View style={box.between}>
            <Words style={[text.strong, box.fill]}>{line.name}</Words>
            <Label style={text.strong}>{line.isAccepted ? rupees(line.pricePaise) : 'Not done'}</Label>
          </View>
          <Words style={text.small}>
            {!line.isAccepted ? `Comes back as it was: ${line.note}`
              : line.before === 0 ? `Found in your bag: ${quantityText(line.quantity, line.unit)}`
                : line.before !== line.quantity ? `You said ${quantityText(line.before, line.unit)}, we found ${quantityText(line.quantity, line.unit)}. It was ${rupees(line.beforePaise)}.`
                  : line.beforePaise !== line.pricePaise ? `It was ${line.beforePaise ? rupees(line.beforePaise) : 'without a price'}.` : quantityText(line.quantity, line.unit)}
          </Words>
          {line.isAccepted && line.note !== '' && <Words style={text.small}>{`Seen before the work: ${line.note}`}</Words>}
        </View>
      ))}
      {quote.risk !== '' && <Words style={styles.risk}>{`Please note: ${quote.risk}`}</Words>}
      {quote.photos.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false}>{quote.photos.map((path) => <Image accessibilityLabel="Photo of the shop" key={path} source={{ uri: photoUrl(path) }} style={styles.photo} />)}</ScrollView>}
      {isLater && <Words style={styles.risk}>{`New return time: ${windowText(quote.dueAt, today)}`}</Words>}
      <View style={styles.total}>
        <View style={box.between}><Words>First estimate</Words><Words>{rupees(quote.oldPaise)}</Words></View>
        <View style={box.between}><Label style={text.title}>Final price</Label><Label style={text.title}>{rupees(quote.totalPaise)}</Label></View>
        {by !== 0 && <Words style={text.small}>{by > 0 ? `${rupees(by)} more than the estimate` : `${rupees(-by)} less than the estimate`}</Words>}
        {paid > 0 && <Words style={text.small}>{quote.totalPaise > paid ? `You paid ${rupees(paid)}, so ${rupees(quote.totalPaise - paid)} is still to pay.` : quote.totalPaise < paid ? `${rupees(paid - quote.totalPaise)} goes back to your wallet.` : 'It is paid already.'}</Words>}
      </View>
      <Button busy={busy} icon={icons.check} label="Approve" onPress={() => void onAnswer('approve', '')} />
      <View style={styles.more}>
        <TextLink label="Ask to check again" onPress={() => setAsking('correct')} />
        <TextLink label="Call the shop" onPress={() => void Linking.openURL(`tel:+91${order.shop.phone}`)} />
        <TextLink label={order.kind === 'visit' ? 'Say no' : 'Say no and get it back'} onPress={() => setAsking('reject')} tint={color.error} />
      </View>
      {asking && (
        <Sheet
          footer={<Button busy={busy} disabled={asking === 'correct' && note.trim().length < 3} label={asking === 'correct' ? 'Send to the shop' : 'Say no'} onPress={() => void onAnswer(asking, note.trim()).then((worked) => worked && setAsking(undefined))} tint={asking === 'reject' ? color.error : color.purple} />}
          onClose={() => setAsking(undefined)}
          title={asking === 'correct' ? 'What should be checked?' : 'Say no to this price?'}
        >
          {asking === 'reject' && <Words>{`${order.kind === 'visit' ? 'The visit ends without work.' : 'No work starts. Your things come back as they were.'} ${order.tripFeePaise ? `Only the trip is charged: ${rupees(order.tripFeePaise)}.` : 'You pay nothing.'} What you paid above that goes back to your wallet.`}</Words>}
          <Field label={asking === 'correct' ? 'For example: please weigh it again' : 'Why? (optional)'} maxLength={300} multiline onChangeText={setNote} value={note} />
        </Sheet>
      )}
    </View>
  )
}
const styles = themed(() => ({
  card: { borderColor: color.purple, borderWidth: 1.6 },
  line: { borderTopColor: color.line, borderTopWidth: 1, gap: 2, paddingTop: 8 },
  risk: { color: '#8A5A00', fontWeight: '600' },
  photo: { borderRadius: 12, height: 90, marginRight: 8, width: 90 },
  total: { borderTopColor: color.line, borderTopWidth: 1, gap: 4, paddingTop: 10 },
  more: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
}))
