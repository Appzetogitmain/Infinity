import { useCallback } from 'react'
import { StyleSheet, Text as NativeText } from 'react-native'
import { offerSchema } from '@shared/contracts/food'
import type { OfferDto, OwnedRestaurantDto } from '@shared/contracts/food'
import { Tag as TagIcon } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Card, Empty, Failed, Loading, Page, Row, Tag, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { rupees, showDate } from './model'

const listSchema = z.array(offerSchema)

const discountOf = (offer: OfferDto) =>
  offer.discountType === 'flat'
    ? `${rupees(offer.flatPaise)} off`
    : `${offer.percentBps / 100}% off${offer.maxDiscountPaise > 0 ? `, up to ${rupees(offer.maxDiscountPaise)}` : ''}`

/**
 * The coupons a customer can use at this restaurant right now. Infinity makes them and pays for them:
 * a coupon does not lower what the restaurant gets. A restaurant cannot make its own yet.
 */
export function PublicOffers({ shop, onBack }: { shop: OwnedRestaurantDto; onBack: () => void }) {
  const load = useCallback(() => api(`/food/offers?restaurantId=${shop.id}`, listSchema), [shop.id])
  const { data: offers, error, reload } = useLoad(load, 0, `food.offers.${shop.id}`)

  return (
    <Page onBack={onBack} onRefresh={reload} title="Offers">
      <Text size="caption" tone="muted">Coupons your customers can use now. Infinity sets them up and pays for the discount.</Text>
      {!offers ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : offers.length === 0 ? (
        <Empty icon={TagIcon}>No coupon is running for your restaurant right now.</Empty>
      ) : (
        offers.map((offer) => (
          <Card key={offer.code} title={offer.code}>
            <NativeText style={styles.discount}>{discountOf(offer)}</NativeText>
            <NativeText style={styles.sub}>
              {offer.minOrderPaise > 0 ? `On orders of ${rupees(offer.minOrderPaise)} or more` : 'On any order'}
              {offer.endsAt ? ` · until ${showDate(offer.endsAt)}` : ''}
            </NativeText>
            {offer.isFirstOrderOnly && (
              <Row>
                <Tag label="First order only" tone="info" />
              </Row>
            )}
          </Card>
        ))
      )}
      <Text size="caption" tone="muted">Making your own offers is coming soon.</Text>
    </Page>
  )
}

const styles = StyleSheet.create({
  discount: { color: colors.text, fontSize: fs.section, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
})
