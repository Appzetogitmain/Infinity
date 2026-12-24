import { useCallback, useState } from 'react'
import { Eye, EyeOff, RefreshCw, Star, Store, ThumbsUp, TriangleAlert, Users, X } from 'lucide-react'
import { adminReviewSchema, type AdminReviewDto } from '@shared/contracts/food'
import { peopleReviewsSchema, type ReviewSummary } from '@shared/contracts/food/people'
import { card, Pill, PillTabs, plainButton, SearchBox, smallButton, StatCards, Toolbar, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, dateTime, useAction } from './parts'
import { count, Initials, ServerPager, useSettled } from './PersonParts'

const PAGE = 10
const bars: Record<number, string> = { 5: 'bg-emerald-500', 4: 'bg-lime-500', 3: 'bg-amber-400', 2: 'bg-orange-500', 1: 'bg-red-500' }
const moods: Record<number, [label: string, tone: Tone]> = {
  5: ['Loved it', 'green'],
  4: ['Good', 'green'],
  3: ['Okay', 'amber'],
  2: ['Poor', 'red'],
  1: ['Bad', 'red'],
}
const verdict = (average: number): [string, Tone] =>
  average >= 4.5 ? ['Excellent', 'green'] : average >= 4 ? ['Very good', 'green'] : average >= 3 ? ['Average', 'amber'] : ['Needs work', 'red']

const Stars = ({ rating }: { rating: number }) => (
  <span role="img" aria-label={`${rating} of 5 stars`} className="flex text-amber-400">
    {[1, 2, 3, 4, 5].map((star) => (
      <Star key={star} className={`size-4 ${star <= rating ? 'fill-current' : 'text-slate-300'}`} />
    ))}
  </span>
)

/** The average, and how many reviews have each number of stars. A click reads only those. */
function Summary({ summary, rating, onPick }: { summary: ReviewSummary; rating?: number; onPick: (rating?: number) => void }) {
  const mood = summary.average === null ? undefined : verdict(summary.average)
  return (
    <section className={`${card} p-6`}>
      <div className="flex items-end gap-4">
        <span className="text-5xl font-extrabold text-amber-500">{summary.average?.toFixed(1) ?? '–'}</span>
        <div className="space-y-1">
          <Stars rating={Math.round(summary.average ?? 0)} />
          <p className="text-xs text-slate-500">{count(summary.total)} reviews</p>
        </div>
      </div>
      {mood && (
        <div className="mt-3">
          <Pill tone={mood[1]}>{mood[0]}</Pill>
        </div>
      )}
      <div role="group" aria-label="Filter by rating" className="mt-6 space-y-1.5">
        {summary.levels.map((level) => (
          <button
            key={level.stars}
            type="button"
            aria-pressed={rating === level.stars}
            onClick={() => onPick(rating === level.stars ? undefined : level.stars)}
            className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 ${rating === level.stars ? 'bg-amber-50 ring-2 ring-amber-400' : 'hover:bg-slate-50'}`}
          >
            <span className="flex w-8 items-center gap-1 text-xs font-bold text-slate-700">
              {level.stars} <Star className="size-3.5 fill-amber-400 text-amber-400" />
            </span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
              <span className={`block h-full rounded-full ${bars[level.stars]}`} style={{ width: `${level.percent}%` }} />
            </span>
            <span className="w-16 text-right text-xs text-slate-500">
              <b className="text-slate-800">{count(level.count)}</b> {level.percent}%
            </span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-xs text-slate-500">Click a row to read only those reviews.</p>
    </section>
  )
}

function ReviewRow({ review, busy, onHide }: { review: AdminReviewDto; busy: boolean; onHide: () => void }) {
  const [label, tone] = moods[review.rating] ?? ['Okay', 'amber']
  const Icon = review.isHidden ? Eye : EyeOff
  return (
    <li className="flex gap-4 p-5">
      <Initials name={review.customerName} />
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-slate-900">{review.customerName || 'Customer'}</span>
          <Stars rating={review.rating} />
          <Pill tone={tone}>{label}</Pill>
          <span className="ml-auto text-xs text-slate-500">{dateTime(review.createdAt)}</span>
        </div>
        <p className={`rounded-2xl bg-slate-50 px-4 py-3 text-sm break-words whitespace-pre-wrap ${review.comment ? 'text-slate-700' : 'text-slate-400 italic'}`}>
          {review.comment || 'Rated without a comment.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Pill>
            <Store className="size-3" /> {review.restaurantName}
          </Pill>
          <Pill># {review.orderNumber}</Pill>
          <button type="button" disabled={busy} onClick={onHide} className={`${smallButton} ml-auto inline-flex items-center gap-1`}>
            <Icon className="size-3.5" /> {review.isHidden ? 'Show again' : 'Hide'}
          </button>
        </div>
      </div>
    </li>
  )
}

export function ReviewsPage() {
  const [list, setList] = useState<'shown' | 'hidden'>('shown')
  const [rating, setRating] = useState<number>()
  const [text, setText] = useState('')
  const [page, setPage] = useState(0)
  const search = useSettled(text.trim())
  const { run, busy, error } = useAction()
  const fetchReviews = useCallback(() => {
    const query = new URLSearchParams({ hidden: String(list === 'hidden'), search, offset: String(page * PAGE), limit: String(PAGE) })
    if (rating) query.set('rating', String(rating))
    return api(`/people/reviews?${query}`, peopleReviewsSchema)
  }, [list, rating, search, page])
  const state = useLoad(fetchReviews)
  const pick = (stars?: number) => {
    setRating(stars)
    setPage(0)
  }
  const setHidden = ({ id, isHidden }: AdminReviewDto) =>
    run(async () => {
      await api(`/reviews/${id}/hidden`, adminReviewSchema, { method: 'PUT', body: { isHidden: !isHidden } })
      // The last review of the last page is gone from this list, so the page before it opens.
      if (page > 0 && state.data?.rows.length === 1) setPage(page - 1)
      else await state.reload()
    })

  return (
    <div className="space-y-6">
      <Toolbar
        note={
          <PillTabs
            value={list}
            onChange={(value) => {
              setList(value)
              pick()
            }}
            tabs={[
              { value: 'shown', label: 'Shown to customers' },
              { value: 'hidden', label: 'Hidden' },
            ]}
          />
        }
      >
        <SearchBox
          label="Search restaurant, customer or order"
          value={text}
          onChange={(value) => {
            setText(value)
            setPage(0)
          }}
        />
        <button type="button" className={plainButton} onClick={() => void state.reload()}>
          <RefreshCw className="size-4" /> Refresh
        </button>
      </Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {({ rows, total, summary }) => (
          <>
            <StatCards
              stats={[
                { label: 'Average rating', value: summary.average?.toFixed(1) ?? '–', note: 'Out of 5', icon: Star, tone: 'amber' },
                { label: 'Total reviews', value: summary.total, icon: Users },
                { label: 'Happy (4 and 5 stars)', value: summary.total ? `${summary.happyPercent}%` : '–', icon: ThumbsUp, tone: 'green' },
                { label: 'Needs attention (1 and 2 stars)', value: summary.unhappy, icon: TriangleAlert, tone: 'red' },
              ]}
            />
            <div className="grid items-start gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
              <Summary summary={summary} rating={rating} onPick={pick} />
              <section className={`${card} overflow-hidden`}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                  <h2 className="font-bold text-slate-900">
                    Restaurant reviews <span className="font-normal text-slate-500">({count(total)})</span>
                  </h2>
                  {rating && (
                    <button type="button" onClick={() => pick()} className={`${smallButton} inline-flex items-center gap-1`}>
                      {rating} star only <X className="size-3" />
                    </button>
                  )}
                </div>
                {rows.length ? (
                  <ul className="divide-y divide-slate-100">
                    {rows.map((review) => (
                      <ReviewRow key={review.id} review={review} busy={busy} onHide={() => void setHidden(review)} />
                    ))}
                  </ul>
                ) : (
                  <p className="px-6 py-20 text-center font-semibold text-slate-700">
                    {rating ? `No ${rating}-star reviews` : list === 'hidden' ? 'No hidden reviews' : 'No reviews yet'}
                  </p>
                )}
                <ServerPager page={page} size={PAGE} total={total} onPage={setPage} />
              </section>
            </div>
          </>
        )}
      </LoadState>
      <p className="text-xs text-slate-500">
        A hidden review is not shown to customers and does not count in the restaurant&apos;s rating. Customers do not rate delivery partners yet.
      </p>
    </div>
  )
}
