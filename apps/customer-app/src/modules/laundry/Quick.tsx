import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { matchSchema, shopPageSchema, unitNames } from '@shared/contracts/laundry'
import type { Match, ServiceId, ShopPage } from '@shared/contracts/laundry'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { Chip, Header, Notice, Option, TextLink, Words, box, icons, text } from '../../kit/parts'
import { Button } from '../../ui'
import { changeLine, dayOf, dayText, hoursText, kindFor, placesOf } from './model'
import { ShopRow, emoji, serviceName, styles } from './parts'
import { useAction, useLaundry } from './store'

const quick: ServiceId[] = ['wash_fold', 'steam_ironing', 'dry_cleaning', 'shoe_cleaning', 'bag_cleaning', 'premium_care']

/** A pickup in a few taps: what it is, and the shop that can come first. The customer sees the shop before anything is booked. */
export function QuickPage() {
  const { back, book, open, pickCart } = useLaundry()
  const { busy, error, run } = useAction()
  const [service, setService] = useState<ServiceId>('wash_fold')
  const [found, setFound] = useState<{ match: Match; page: ShopPage } | null>()
  const [rateId, setRateId] = useState('')
  const [today] = useState(() => dayOf(Date.now()))
  const at = book?.address?.location
  const rates = found ? found.page.rates.filter((rate) => rate.service === service) : []
  const rate = rates.find(({ id }) => id === rateId) ?? rates.find(({ unit }) => unit === 'kg') ?? rates[0]

  const search = () =>
    void run(async () => {
      if (!at) return
      const match = await api(`/laundry/match?latitude=${at.latitude}&longitude=${at.longitude}&service=${service}`, matchSchema)
      setFound(match && { match, page: await api(`/laundry/shops/${match.shop.id}?latitude=${at.latitude}&longitude=${at.longitude}`, shopPageSchema) })
    })
  const go = () => {
    if (!found || !rate) return
    const { id, name, offers } = found.page
    // Nobody has to weigh at home: the shop does it, and asks before it charges.
    pickCart({ isFirm: false, kind: kindFor(placesOf(offers, service)), lines: changeLine([], rate, 1), shopId: id, shopName: name })
    open({ name: 'cart' })
  }

  return (
    <View style={box.fill}>
      <Header onBack={back} title="Quick pickup" />
      <ScrollView contentContainerStyle={box.content}>
        <View style={box.card}>
          <Words style={text.strong}>What should we collect?</Words>
          <View style={styles.tags}>{quick.map((id) => <Chip key={id} label={`${emoji[id]} ${serviceName(id)}`} on={service === id} onPress={() => { setService(id); setFound(undefined); setRateId('') }} />)}</View>
          <Words>You do not have to weigh or count. The shop checks everything and sends you the final price. Nothing starts before you say yes.</Words>
        </View>
        {!at ? <Notice action={{ label: 'Choose an address', onPress: () => open({ name: 'addresses' }) }} icon={icons.pin} title="Where should we collect it?" /> : (
          <>
            {error !== '' && <Words style={text.error}>{error}</Words>}
            {!found && <Button busy={busy} icon={icons.search} label="Find a shop for me" onPress={search} />}
            {found === null && <Notice body="No shop collects this at your address in the next days. Try another service or address." icon={icons.store} title="Nobody can come yet" />}
            {found && rate && (
              <>
                <Words style={text.strong}>{`Can come first: ${dayText(found.match.start.day, today)}, ${hoursText(found.match.start.hour)}`}</Words>
                <ShopRow onPress={() => open({ id: found.page.id, name: 'shop', service })} shop={found.match.shop} />
                <View accessibilityRole="radiogroup" style={box.card}>
                  {rates.map((one) => <Option key={one.id} label={one.name} on={one.id === rate.id} onPress={() => setRateId(one.id)} price={one.unit === 'quote' ? 'After inspection' : `${rupees(one.pricePaise)} / ${unitNames[one.unit]}`} role="radio" />)}
                  {found.page.minimumPaise > 0 && <Words style={text.small}>{`Smallest order ${rupees(found.page.minimumPaise)}`}</Words>}
                </View>
                <Button label="Continue with this shop" onPress={go} />
              </>
            )}
            <View style={styles.middle}><TextLink label="Choose a shop myself" onPress={() => open({ name: 'shops', service, title: 'Shops near you' })} /></View>
          </>
        )}
      </ScrollView>
    </View>
  )
}
