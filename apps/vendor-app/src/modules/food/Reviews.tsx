import { useCallback, useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import { reviewSchema } from '@shared/contracts/food'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { MessageSquare, Star } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Card, Choices, Empty, Failed, Fill, Loading, Page, Row, Stars, Strong, Text } from '../../ui'
import { useLoad } from '../../useLoad'
import { ShareBar } from './charts'
import { showDate, starCounts } from './model'

const listSchema = z.array(reviewSchema)
/** The server gives the newest reviews, at most this many. */
const MOST = 50
const filters = [['all', 'All'], ['words', 'With a comment'], ['5', '5 ★'], ['4', '4 ★'], ['3', '3 ★'], ['2', '2 ★'], ['1', '1 ★']] as const
type Filter = (typeof filters)[number][0]

/**
 * What customers said: the rating, how the latest reviews split over the stars, and each review.
 * The rating counts every review. The list is what customers see: the newest 50, without those an admin has hidden.
 */
export function Reviews({ shop, onBack }: { shop: OwnedRestaurantDto; onBack: () => void }) {
  const load = useCallback(() => api(`/food/restaurants/${shop.id}/reviews`, listSchema), [shop.id])
  const { data: reviews, error, reload } = useLoad(load, 0, `food.reviews.${shop.id}`)
  const [filter, setFilter] = useState<Filter>('all')
  const shown = (reviews ?? []).filter((review) => (filter === 'all' ? true : filter === 'words' ? review.comment !== '' : review.rating === Number(filter)))
  const counts = starCounts(reviews ?? [])

  return (
    <Page onBack={onBack} onRefresh={reload} title="Reviews">
      <Box>
        <Row>
          <View style={styles.score}>
            <NativeText style={styles.rating}>{shop.ratingCount ? shop.rating.toFixed(1) : '–'}</NativeText>
            <Stars value={shop.rating} />
            <NativeText style={styles.sub}>{shop.ratingCount ? `${shop.ratingCount} ${shop.ratingCount === 1 ? 'review' : 'reviews'}` : 'Not rated yet'}</NativeText>
          </View>
          {reviews && reviews.length > 0 && (
            <Fill>
              {counts.map(({ stars, count }) => (
                <ShareBar key={stars} name={`${stars} ★`} percent={(count / reviews.length) * 100} value={String(count)} />
              ))}
            </Fill>
          )}
        </Row>
        {reviews && reviews.length > 0 && (
          <Text size="caption" tone="muted">
            {reviews.length >= MOST ? `The bars count your latest ${MOST} reviews.` : 'The bars count the reviews customers can see.'}
          </Text>
        )}
      </Box>

      {!reviews ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : reviews.length === 0 ? (
        <Empty icon={Star}>No reviews yet. A customer can rate an order after it is delivered.</Empty>
      ) : (
        <>
          {error && <Text size="caption" tone="danger">{error}</Text>}
          <Choices label="Show" onPress={setFilter} options={filters} value={filter} />
          {shown.length === 0 && <Empty icon={MessageSquare}>No review matches this filter.</Empty>}
          {shown.map((review) => (
            <Card key={review.id} title={review.customerName || 'Customer'}>
              <Row>
                <Fill>
                  <Stars value={review.rating} />
                </Fill>
                <NativeText style={styles.sub}>{showDate(review.createdAt)}</NativeText>
              </Row>
              {review.comment !== '' ? <NativeText style={styles.comment}>{review.comment}</NativeText> : <NativeText style={styles.sub}>No comment</NativeText>}
            </Card>
          ))}
          <Strong>Replying to a review</Strong>
          <Text size="caption" tone="muted">Coming soon. For now a review can only be read here.</Text>
        </>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  score: { alignItems: 'center', gap: 4, minWidth: 96 },
  rating: { color: colors.text, fontSize: 34, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: fs.label },
  comment: { color: colors.text, fontSize: fs.body, lineHeight: 19 },
})
