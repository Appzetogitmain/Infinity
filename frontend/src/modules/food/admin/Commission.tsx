import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { ActionError, AddButton, box, Cell, Field, IconButton, SearchBox, TableCard, Toolbar, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { ConfirmWindow } from './documentParts'
import { inForm, toBps } from './parts'
import { matches, shortId, useRestaurants } from './restaurantParts'

/** What the platform keeps of each order, restaurant by restaurant. */
export function CommissionPage() {
  const { state, action, patch } = useRestaurants()
  const [query, setQuery] = useState('')
  /** The restaurant in the window. "new" asks for one first. */
  const [open, setOpen] = useState<OwnedRestaurantDto | 'new'>()
  const [removing, setRemoving] = useState<OwnedRestaurantDto>()
  const save = async (id: string, commissionBps: number) => {
    if (!(await patch(id, { commissionBps }))) return
    setOpen(undefined)
    setRemoving(undefined)
  }
  return (
    <LoadState {...state}>
      {({ restaurants }) => {
        const approved = restaurants.filter((r) => r.status === 'approved')
        const without = approved.filter((r) => !r.commissionBps)
        return (
          <div className="space-y-6">
            <Toolbar note="Charged on the food without GST. A change applies to new orders only: an order keeps the rate it was placed with.">
              <SearchBox label="Search by restaurant name or ID" value={query} onChange={setQuery} />
              <AddButton label="Add Commission" onClick={() => setOpen('new')} />
            </Toolbar>
            {without.length > 0 && (
              <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {without.length === 1 ? 'One approved restaurant has' : `${without.length} approved restaurants have`} no commission: the platform keeps nothing of the food they sell.
              </p>
            )}
            {!open && !removing && <ActionError error={action.error} />}
            <Rates
              restaurants={approved.filter((r) => r.commissionBps > 0 && matches(r, query))}
              onEdit={setOpen}
              onRemove={setRemoving}
            />
            {open && (
              <RateWindow
                restaurant={open === 'new' ? undefined : open}
                choices={without}
                busy={action.busy}
                error={action.error}
                onClose={() => setOpen(undefined)}
                onSave={(id, bps) => void save(id, bps)}
              />
            )}
            {removing && (
              <ConfirmWindow
                title="Delete restaurant commission?"
                note={`New orders of ${removing.name} will be free of commission until you add a rate again.`}
                submit="Yes, delete"
                busy={action.busy}
                error={action.error}
                onClose={() => setRemoving(undefined)}
                onSubmit={() => void save(removing.id, 0)}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

function Rates({ restaurants, onEdit, onRemove }: {
  restaurants: OwnedRestaurantDto[]
  onEdit: (restaurant: OwnedRestaurantDto) => void
  onRemove: (restaurant: OwnedRestaurantDto) => void
}) {
  const { shown, start, pager } = usePager(restaurants)
  return (
    <TableCard
      columns={['S.No', 'Restaurant Name', 'Restaurant ID', 'Default Commission', { label: 'Action', className: 'text-center' }]}
      isEmpty={!restaurants.length}
      empty="No commissions found"
      emptyNote="Add one for a restaurant that is approved."
      footer={pager}
    >
      {shown.map((r, index) => (
        <tr key={r.id} className="hover:bg-slate-50/80">
          <Cell className="font-medium">{start + index + 1}</Cell>
          <Cell className="font-medium text-blue-600">{r.name}</Cell>
          <Cell>#{shortId(r.id)}</Cell>
          <Cell className="font-semibold text-slate-900">{inForm(r.commissionBps)}%</Cell>
          <Cell>
            <div className="flex justify-center gap-1">
              <IconButton icon={Pencil} label={`Edit the commission of ${r.name}`} onClick={() => onEdit(r)} />
              <IconButton icon={Trash2} tone="red" label={`Delete the commission of ${r.name}`} onClick={() => onRemove(r)} />
            </div>
          </Cell>
        </tr>
      ))}
    </TableCard>
  )
}

function RateWindow({ restaurant, choices, busy, error, onClose, onSave }: {
  restaurant: OwnedRestaurantDto | undefined
  /** The restaurants that have no rate yet. */
  choices: OwnedRestaurantDto[]
  busy: boolean
  error?: string
  onClose: () => void
  onSave: (id: string, bps: number) => void
}) {
  const [chosen, setChosen] = useState(restaurant?.id ?? '')
  const [percent, setPercent] = useState(restaurant ? inForm(restaurant.commissionBps) : '')
  return (
    <Window
      title={restaurant ? 'Edit Restaurant Commission' : 'Add Restaurant Commission'}
      submit={restaurant ? 'Update' : 'Create'}
      isBlocked={busy || !chosen}
      onClose={onClose}
      onSubmit={() => onSave(chosen, toBps(percent))}
    >
      {restaurant ? (
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
          <p className="font-semibold text-slate-900">{restaurant.name}</p>
          <p className="text-xs text-slate-600">#{shortId(restaurant.id)}</p>
        </div>
      ) : (
        <Field label="Restaurant *" note={choices.length ? undefined : 'Every approved restaurant has a commission already.'}>
          <select required value={chosen} onChange={(e) => setChosen(e.target.value)} className={box}>
            <option value="">Select a restaurant</option>
            {choices.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}, {r.city} (#{shortId(r.id)})
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Default Commission (%) *">
        <input type="number" required min={0.01} max={100} step={0.01} placeholder="Such as 10" value={percent} onChange={(e) => setPercent(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
