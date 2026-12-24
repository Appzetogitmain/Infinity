import { useCallback } from 'react'
import { Image, StyleSheet, Text as NativeText, View } from 'react-native'
import { menuSchema, offerSchema } from '@shared/contracts/food'
import type { MenuDto, MenuItemDto, OfferDto, RestaurantDto } from '@shared/contracts/food'
import { ApiRequestError } from '@shared/contracts/http'
import { Clock, MapPin, Store, Utensils } from 'lucide-react-native'
import { z } from 'zod'
import { api, photoUrl } from '../../../api'
import { colors, fs } from '../../../theme'
import { Box, Empty, Failed, Fill, Heading, Loading, Page, Row, Stars, Strong, Tag, Text, Thumb, VegMark } from '../../../ui'
import { useLoad } from '../../../useLoad'
import { percentOff, priceOf, rupees } from '../model'
import { useBack } from '../more/shared'
import type { MoreProps } from '../more/shared'
import { dayOf, discountLine, placeOf, ratingLine } from './model'
import { Tags } from './parts'

const offersSchema = z.array(offerSchema)
/** Without a menu, customers cannot find the restaurant at all. */
type Seen = { menu: MenuDto | undefined; offers: OfferDto[] }

/**
 * The restaurant as customers see it, read from the same routes as the customer app: the cover, name, rating,
 * cuisines and timing, the offers they can use, and the menu by category. Nothing can be changed here.
 */
export function Storefront({ shop, onBack }: MoreProps) {
  useBack(onBack)
  const load = useCallback(async (): Promise<Seen> => {
    try {
      const [menu, offers] = await Promise.all([
        api(`/food/restaurants/${shop.id}`, menuSchema),
        api(`/food/offers?restaurantId=${shop.id}`, offersSchema),
      ])
      return { menu, offers }
    } catch (e) {
      // Customers get the same "not found": the restaurant is not approved yet, or an admin switched it off.
      if (e instanceof ApiRequestError && e.status === 404) return { menu: undefined, offers: [] }
      throw e
    }
  }, [shop.id])
  const { data, error, reload } = useLoad(load, 0, `food-storefront-${shop.id}`)

  return (
    <Page onBack={onBack} onRefresh={reload} title="Storefront">
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {error ? <Text size="caption" tone="danger">{error}</Text> : null}
          <Front restaurant={data.menu?.restaurant ?? shop} />
          {data.menu ? (
            <>
              <Heading>Offers customers can use</Heading>
              {data.offers.length === 0 ? (
                <Text tone="muted">No offers right now.</Text>
              ) : (
                data.offers.map((offer) => <Offer key={offer.code} offer={offer} />)
              )}
              {data.menu.categories.length === 0 ? (
                <Empty icon={Utensils}>Customers see no dishes yet. A dish shows here after an admin approves it.</Empty>
              ) : (
                data.menu.categories.map((category) => (
                  <View key={category.id} style={styles.group}>
                    <Heading>{`${category.name} (${category.items.length})`}</Heading>
                    <Box>
                      {category.items.map((item, index) => <Dish first={index === 0} item={item} key={item.id} />)}
                    </Box>
                  </View>
                ))
              )}
              <Text size="caption" tone="muted">
                A dish that waits for approval is not shown to customers. A dish that is out of stock, or not served at this hour, shows as unavailable.
              </Text>
            </>
          ) : (
            <Box alert>
              <Strong>Customers cannot see this restaurant now</Strong>
              <Text tone="muted">
                {shop.status === 'pending'
                  ? 'An admin is still checking it. It shows to customers after it is approved.'
                  : shop.status === 'rejected'
                    ? 'An admin did not accept it. Correct the details and send them again.'
                    : 'An admin has switched it off. Ask support to switch it on again.'}
              </Text>
            </Box>
          )}
        </>
      )}
    </Page>
  )
}

/** The top of the restaurant's page in the customer app. */
function Front({ restaurant }: { restaurant: RestaurantDto }) {
  const place = placeOf(restaurant)
  return (
    <View style={styles.front}>
      {restaurant.coverImage ? (
        <Image accessibilityIgnoresInvertColors accessibilityLabel={`Cover photo of ${restaurant.name}`} source={{ uri: photoUrl(restaurant.coverImage) }} style={styles.cover} />
      ) : (
        <View style={[styles.cover, styles.noCover]}>
          <Store color={colors.primary} size={36} />
          <Text size="caption" tone="muted">No cover photo yet</Text>
        </View>
      )}
      <View style={styles.frontBody}>
        <NativeText accessibilityRole="header" style={styles.name}>{restaurant.name}</NativeText>
        <View style={styles.rating}>
          {restaurant.ratingCount > 0 && <Stars value={restaurant.rating} />}
          <Text size="caption" tone="muted">{ratingLine(restaurant)}</Text>
        </View>
        {restaurant.cuisines.length > 0 && <Text tone="muted">{restaurant.cuisines.join(' · ')}</Text>}
        <Tags>
          <Tag label={restaurant.isOpen ? 'Open now' : 'Closed now'} tone={restaurant.isOpen ? 'success' : 'neutral'} />
          {restaurant.isPureVeg && <Tag label="Pure veg" tone="success" />}
        </Tags>
        {!restaurant.isOpen && restaurant.closedReason ? <Text size="caption" tone="muted">{restaurant.closedReason}</Text> : null}
        <View style={styles.facts}>
          <View style={styles.fact}>
            <Clock color={colors.primary} size={18} />
            <Fill>
              <Strong>{restaurant.prepMinutes} min</Strong>
              <Text size="caption" tone="muted">Cooking time</Text>
            </Fill>
          </View>
          <View style={styles.fact}>
            <MapPin color={colors.primary} size={18} />
            <Fill>
              <Strong>{place || '–'}</Strong>
              <Text size="caption" tone="muted">Location</Text>
            </Fill>
          </View>
        </View>
        {restaurant.description ? <Text tone="muted">{restaurant.description}</Text> : null}
      </View>
    </View>
  )
}

const Offer = ({ offer }: { offer: OfferDto }) => (
  <Box>
    <Row>
      <View style={styles.code}>
        <NativeText style={styles.codeText}>{offer.code}</NativeText>
      </View>
      <Fill>
        <Strong>{discountLine(offer)}</Strong>
        <Text size="caption" tone="muted">
          {[offer.isFirstOrderOnly ? 'First order only' : '', offer.endsAt ? `Ends ${dayOf(offer.endsAt)}` : 'No end date'].filter(Boolean).join(' · ')}
        </Text>
      </Fill>
    </Row>
  </Box>
)

/** One dish of the customer's menu. An unavailable dish is greyed, as it is for the customer. */
function Dish({ item, first }: { item: MenuItemDto; first: boolean }) {
  const off = item.variants.length ? 0 : percentOff(item)
  return (
    <View style={[styles.dish, !first && styles.dishLine, !item.isAvailable && styles.dim]}>
      <Thumb icon={Utensils} image={photoUrl(item.image)} size={56} />
      <Fill>
        <View style={styles.dishName}>
          <View style={styles.mark}>
            <VegMark type={item.foodType} />
          </View>
          <Fill>
            <Strong>{item.name}</Strong>
          </Fill>
        </View>
        <View style={styles.priceRow}>
          <NativeText style={styles.price}>{priceOf(item)}</NativeText>
          {off > 0 && <NativeText style={styles.was}>{rupees(item.mrpPaise)}</NativeText>}
          {off > 0 && <Tag label={`${off}% off`} tone="success" />}
        </View>
        {item.description ? <NativeText numberOfLines={2} style={styles.about}>{item.description}</NativeText> : null}
        {!item.isAvailable || item.isFreeDelivery || item.isRecommended ? (
          <Tags>
            {!item.isAvailable && <Tag label="Unavailable now" />}
            {item.isRecommended && <Tag label="Recommended" tone="info" />}
            {item.isFreeDelivery && <Tag label="Free delivery" tone="success" />}
          </Tags>
        ) : null}
      </Fill>
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  front: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  cover: { height: 150, width: '100%' },
  noCover: { alignItems: 'center', backgroundColor: colors.soft, gap: 6, justifyContent: 'center' },
  frontBody: { gap: 8, padding: 14 },
  name: { color: colors.text, fontSize: fs.title, fontWeight: '700' },
  rating: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  facts: { flexDirection: 'row', gap: 10 },
  fact: { alignItems: 'center', backgroundColor: colors.surfaceLight, borderRadius: 14, flex: 1, flexDirection: 'row', gap: 8, padding: 10 },
  code: { backgroundColor: colors.soft, borderColor: colors.line, borderRadius: 10, borderStyle: 'dashed', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  codeText: { color: colors.primary, fontSize: fs.body, fontWeight: '700', letterSpacing: 0.5 },
  dish: { flexDirection: 'row', gap: 12, paddingVertical: 8 },
  dishLine: { borderTopColor: colors.border, borderTopWidth: 1 },
  dim: { opacity: 0.5 },
  dishName: { flexDirection: 'row', gap: 6 },
  mark: { paddingTop: 3 },
  priceRow: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 3 },
  price: { color: colors.text, fontSize: fs.card, fontWeight: '700' },
  was: { color: colors.textMuted, fontSize: fs.secondary, textDecorationLine: 'line-through' },
  about: { color: colors.textSecondary, fontSize: fs.secondary },
})
