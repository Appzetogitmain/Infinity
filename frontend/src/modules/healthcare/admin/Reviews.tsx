import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { z } from 'zod'
import { adminHealthReviewSchema } from '@shared/contracts/healthcare/admin'
import { ActionError, Cell, control, IconButton, SearchBox, TableCard, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, when } from './api'

const fetchReviews = () => api('/reviews', z.array(adminHealthReviewSchema))

/** What customers wrote after an appointment. */
export function ReviewsPage() {
  const state = useLoad(fetchReviews)
  const { run, busy, error } = useAction()
  const [search, setSearch] = useState('')
  const [stars, setStars] = useState('')
  const query = search.trim().toLowerCase()
  const rows = (state.data ?? []).filter(({ place, title, customer, comment, rating }) => `${place} ${title} ${customer} ${comment}`.toLowerCase().includes(query) && (!stars || rating === Number(stars)))
  const { shown, pager } = usePager(rows)
  const remove = (id: string) => {
    if (!window.confirm('Delete this review? Its stars no longer count. This cannot be undone.')) return
    void run(async () => {
      await api(`/reviews/${id}`, z.null(), { method: 'DELETE' })
      await state.reload()
    })
  }
  return (
    <div className="space-y-6">
      <Toolbar note="The newest 500 reviews. Delete only what breaks the rules, such as insults or details of an illness. Every look at this page is in the audit log.">
        <SearchBox label="Search by clinic, doctor, customer or words" value={search} onChange={setSearch} />
        <select aria-label="Stars" value={stars} onChange={(e) => setStars(e.target.value)} className={control}>
          <option value="">All stars</option>
          {[5, 4, 3, 2, 1].map((one) => <option key={one} value={one}>{one} stars</option>)}
        </select>
      </Toolbar>
      <ActionError error={error} />
      <LoadState {...state}>
        {() => (
          <TableCard columns={['Written', 'Clinic', 'Doctor or service', 'Customer', 'Stars', 'Review', 'Action']} isEmpty={!rows.length} empty="No reviews found" footer={pager}>
            {shown.map((review) => (
              <tr key={review.id}>
                <Cell className="whitespace-nowrap">{when(review.createdAt)}</Cell>
                <Cell className="font-semibold">{review.place}</Cell>
                <Cell>{review.title}</Cell>
                <Cell>{review.customer || 'Customer'}</Cell>
                <Cell className="whitespace-nowrap">{review.rating} / 5</Cell>
                <Cell>{review.comment || '—'}</Cell>
                <Cell><IconButton icon={Trash2} tone="red" label="Delete this review" disabled={busy} onClick={() => remove(review.id)} /></Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
    </div>
  )
}
