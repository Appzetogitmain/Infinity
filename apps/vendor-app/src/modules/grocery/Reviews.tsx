import { useCallback, useState } from 'react'
import { StyleSheet, Text as NativeText, View } from 'react-native'
import { reviewSchema } from '@shared/contracts/grocery'
import type { OwnedStoreDto } from '@shared/contracts/grocery/partner'
import { Star } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import { colors, fs } from '../../theme'
import { Box, Card, Empty, Failed, Fill, Loading, Page, Row, Segment, Stars, Strong, Text } from '../../ui'
import { ShareBar } from './charts'
import { useLive } from './live'
import { firstName, percentOf, plural, showDateOnly } from './model'

const listSchema = z.array(reviewSchema)
type Shown = 'all' | 'comments'

/** What customers said about the store: its rating, and the newest reviews as customers see them. */
export function ReviewsPage({ store, onBack, onStoreChanged }: {
  store: OwnedStoreDto
  onBack: () => void
  /** Reads the store again, for its rating. */
  onStoreChanged: () => Promise<void>
}) {
  const path = `/grocery/stores/${store.id}/reviews`
  const load = useCallback(() => api(path, listSchema), [path])
  const { data: reviews, error, reload } = useLive(load, 60_000)
  const [shown, setShown] = useState<Shown>('all')
  const withComment = reviews?.filter((review) => review.comment !== '') ?? []
  const list = shown === 'comments' ? withComment : (reviews ?? [])
  const refresh = () => Promise.all([reload(), onStoreChanged()])

  return (
    <Page onBack={onBack} onRefresh={refresh} title="Ratings and reviews">
      <Box>
        <Row>
          <NativeText style={styles.rating}>{store.ratingCount ? store.rating.toFixed(1) : '–'}</NativeText>
          <Fill>
            <Stars size={18} value={store.rating} />
            <Text tone="muted">{store.ratingCount ? plural(store.ratingCount, 'rating') : 'Not rated yet'}</Text>
          </Fill>
        </Row>
        <Text size="caption" tone="muted">A customer can rate an order once it is delivered.</Text>
      </Box>

      {!reviews && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {reviews && error && <Text tone="danger">{error}</Text>}
      {reviews && reviews.length === 0 && <Empty icon={Star}>No reviews yet. They show up here as soon as a customer rates an order.</Empty>}
      {reviews && reviews.length > 0 && (
        <>
          <Card title={reviews.length === 1 ? 'Stars in the newest review' : `Stars in the newest ${reviews.length} reviews`}>
            {[5, 4, 3, 2, 1].map((stars) => {
              const count = reviews.filter((review) => review.rating === stars).length
              return <ShareBar key={stars} name={plural(stars, 'star')} percent={percentOf(count, reviews.length)} value={String(count)} />
            })}
          </Card>
          <Segment onChange={setShown} options={[['all', 'All', reviews.length], ['comments', 'With comments', withComment.length]]} value={shown} />
          {list.length === 0 && <Empty icon={Star}>No review has a comment yet.</Empty>}
          {list.map((review) => (
            <Box key={review.id}>
              <Row>
                <View style={styles.face}>
                  <NativeText style={styles.initial}>{firstName(review.customerName).slice(0, 1).toUpperCase()}</NativeText>
                </View>
                <Fill>
                  <Strong>{firstName(review.customerName)}</Strong>
                  <Text size="caption" tone="muted">{showDateOnly(review.createdAt)}</Text>
                </Fill>
                <View style={styles.stars}>
                  <Stars value={review.rating} />
                </View>
              </Row>
              {review.comment !== '' ? <Text>{review.comment}</Text> : <Text size="caption" tone="muted">No comment</Text>}
            </Box>
          ))}
        </>
      )}
    </Page>
  )
}

const styles = StyleSheet.create({
  rating: { color: colors.deep, fontSize: 40, fontWeight: '700' },
  face: { alignItems: 'center', backgroundColor: colors.soft, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  initial: { color: colors.primary, fontSize: fs.card, fontWeight: '700' },
  // In a browser `flex: 0` on a row child is a width of 0, so the three parts are spelled out.
  stars: { flexBasis: 'auto', flexGrow: 0, flexShrink: 0 },
})
