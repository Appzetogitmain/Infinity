import { z } from 'zod'
import { adminReviewSchema } from '@shared/contracts/food'
import { Switch } from '@shared/web-ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, DataTable, dateTime, useAction } from './parts'

const listSchema = z.array(adminReviewSchema)
const fetchReviews = () => api('/reviews', listSchema)

const Stars = ({ rating }: { rating: number }) => (
  <span role="img" aria-label={`${rating} of 5 stars`} className="tracking-widest text-amber-500">
    {'★'.repeat(rating)}
    <span className="text-neutral-300">{'★'.repeat(5 - rating)}</span>
  </span>
)

export function ReviewsPage() {
  const state = useLoad(fetchReviews)
  const { run, busy, error } = useAction()
  const setHidden = (id: string, isHidden: boolean) =>
    run(async () => {
      await api(`/reviews/${id}/hidden`, adminReviewSchema, { method: 'PUT', body: { isHidden } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(reviews) => (
        <>
          <p className="text-sm text-neutral-500">
            The newest 200 reviews of restaurants. A hidden review is not shown to customers and does not count in the restaurant&apos;s rating.
          </p>
          <ActionError error={error} />
          <DataTable
            columns={['Date & Time', 'Order ID', 'Restaurant', 'Customer', 'Rating', 'Review', 'Hidden']}
            rows={reviews.map((review) => ({
              key: review.id,
              search: `${review.restaurantName} ${review.customerName} ${review.orderNumber} ${review.comment}`,
              cells: [
                dateTime(review.createdAt),
                review.orderNumber,
                review.restaurantName,
                review.customerName,
                <Stars rating={review.rating} />,
                <p className="max-w-md break-words whitespace-normal">{review.comment || '—'}</p>,
                <Switch
                  label={`The review of order ${review.orderNumber} is hidden`}
                  checked={review.isHidden}
                  disabled={busy}
                  onChange={(isHidden) => void setHidden(review.id, isHidden)}
                />,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}
