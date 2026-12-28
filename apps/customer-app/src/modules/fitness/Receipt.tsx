import { useCallback } from 'react'
import { Share, View } from 'react-native'
import { invoiceSchema } from '@shared/contracts/fitness/services'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { dayOf, fullDay } from './model'
import { Body, box, Btn, Failed, Header, Loading, text, Words } from './parts'
import { useFitness } from './store'

/** The receipt of a booking, a membership or a package. Sharing it also saves or prints it. */
export function Receipt({ id }: { id: string }) {
  const { back } = useFitness()
  const load = useCallback(() => api(`/fitness/invoices/${id}`, invoiceSchema), [id])
  const { data, error, reload } = useLoad(load)
  if (!data) {
    return (
      <>
        <Header onBack={back} title="Receipt" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const lines = [
    ['Receipt', data.number], ['Date', fullDay(dayOf(data.paidOn))], ['For', data.what], ['Customer', data.customerName], ['Price', rupees(data.pricePaise)],
    ...(data.discountPaise ? [['Discount', `− ${rupees(data.discountPaise)}`]] : []), ['Paid', rupees(data.totalPaise)], ...(data.refundPaise ? [['Given back', rupees(data.refundPaise)]] : []), ['How', data.method],
  ] as [string, string][]
  const share = () => void Share.share({ message: [data.venueName, data.venueAddress, '', ...lines.map(([name, value]) => `${name}: ${value}`)].join('\n') }).catch(() => {})
  return (
    <>
      <Header onBack={back} title="Receipt" />
      <Body>
        <View style={box.card}>
          <Label adjustsFontSizeToFit={false} style={text.strong}>{data.venueName}</Label>
          <Words style={text.small}>{data.venueAddress}</Words>
        </View>
        <View style={box.card}>
          {lines.map(([name, value]) => (
            <View key={name} style={box.between}>
              <Words>{name}</Words>
              <Label adjustsFontSizeToFit={false} style={text.strong}>{value}</Label>
            </View>
          ))}
        </View>
        <Btn label="Share or save" onPress={share} />
      </Body>
    </>
  )
}
