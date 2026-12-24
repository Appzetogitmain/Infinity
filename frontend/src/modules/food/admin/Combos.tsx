import { Fragment, useState } from 'react'
import { ChevronDown, ChevronRight, Pencil, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { comboSchema, type ComboDto } from '@shared/contracts/food/combos'
import { ActionError, AddButton, Cell, control, IconButton, Pill, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ComboWindow } from './ComboWindow'
import { fetchRestaurants, has, useNow, type Choice } from './menuData'
import { RestaurantFilter } from './menuParts'
import { api, rupees, Two } from './parts'

const combosSchema = z.array(comboSchema)
const fetchPage = async () => {
  const [combos, restaurants] = await Promise.all([api('/combos', combosSchema), fetchRestaurants()])
  return { combos, restaurants }
}

/** Dishes of one restaurant sold together at one price. */
export function CombosPage() {
  const state = useLoad(fetchPage)
  return <LoadState {...state}>{(page) => <ComboList {...page} reload={state.reload} />}</LoadState>
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' })
const itemsText = (combo: ComboDto) => combo.lines.map((line) => `${line.name}${line.sizeName ? ` (${line.sizeName})` : ''} x${line.quantity}`).join(' + ')
const phaseOf = ({ startsAt, endsAt }: ComboDto, now: number) => {
  if (startsAt && Date.parse(startsAt) > now) return 'scheduled'
  return endsAt && Date.parse(endsAt) <= now ? 'ended' : 'live'
}

function Schedule({ combo, now }: { combo: ComboDto; now: number }) {
  const phase = phaseOf(combo, now)
  if (phase === 'scheduled' && combo.startsAt) return <Pill tone="blue">Scheduled {day(combo.startsAt)}</Pill>
  if (phase === 'ended' && combo.endsAt) return <Pill>Ended {day(combo.endsAt)}</Pill>
  return combo.endsAt ? <Pill tone="green">Live until {day(combo.endsAt)}</Pill> : null
}

function ComboList({ combos, restaurants, reload }: { combos: ComboDto[]; restaurants: Choice[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const now = useNow()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [phase, setPhase] = useState('')
  const [restaurantId, setRestaurantId] = useState('')
  const [expanded, setExpanded] = useState<string>()
  /** The combo in the window. "new" is an empty form. */
  const [open, setOpen] = useState<ComboDto | 'new'>()

  const found = combos.filter(
    (combo) =>
      (!active || combo.isActive === (active === 'yes')) &&
      (!phase || phaseOf(combo, now) === phase) &&
      (!restaurantId || combo.restaurantId === restaurantId) &&
      has(query, combo.name, combo.restaurantName, itemsText(combo))
  )
  const { shown, pager } = usePager(found)

  const switchCombo = ({ id, name, isActive }: ComboDto) => {
    if (!window.confirm(isActive ? `Deactivate "${name}"?` : `Activate "${name}"?`)) return
    void run(async () => {
      await api(`/combos/${id}`, comboSchema, { method: 'PATCH', body: { isActive: !isActive } })
      await reload()
    })
  }
  const remove = ({ id, name }: ComboDto) => {
    if (!window.confirm(`Delete the combo "${name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/combos/${id}`, z.null(), { method: 'DELETE' })
      await reload()
    })
  }

  return (
    <div className="space-y-6">
      <Toolbar note="Dishes of one restaurant sold together at one price. A combo you save needs no approval.">
        <SearchBox label="Search combos" value={query} onChange={setQuery} />
        <select aria-label="Active" value={active} onChange={(e) => setActive(e.target.value)} className={control}>
          <option value="">Active or not</option>
          <option value="yes">Active</option>
          <option value="no">Inactive</option>
        </select>
        <select aria-label="Schedule" value={phase} onChange={(e) => setPhase(e.target.value)} className={control}>
          <option value="">Any schedule</option>
          <option value="scheduled">Scheduled</option>
          <option value="live">Live</option>
          <option value="ended">Ended</option>
        </select>
        <RestaurantFilter value={restaurantId} options={restaurants} onChange={setRestaurantId} />
        <AddButton label="Add Combo" onClick={() => setOpen('new')} />
      </Toolbar>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Customers cannot see or order combos in the app yet. You can prepare them here.
      </p>
      <ActionError error={error} />
      <TableCard
        columns={['Combo', 'Restaurant', 'Includes', 'Price', 'Status', 'Created', { label: 'Actions', className: 'text-right' }]}
        isEmpty={!found.length}
        empty={combos.length ? 'No combos match.' : 'No combos yet'}
        footer={pager}
      >
        {shown.map((combo) => {
          const isOpen = expanded === combo.id
          return (
            <Fragment key={combo.id}>
              <tr className="hover:bg-slate-50/80">
                <Cell>
                  <div className="flex items-center gap-3">
                    <IconButton
                      icon={isOpen ? ChevronDown : ChevronRight}
                      tone="grey"
                      label={`${isOpen ? 'Hide' : 'Show'} the items of ${combo.name}`}
                      onClick={() => setExpanded(isOpen ? undefined : combo.id)}
                    />
                    <Thumb src={combo.image} name={combo.name} />
                    <span className="font-medium text-slate-900">{combo.name}</span>
                  </div>
                </Cell>
                <Cell>{combo.restaurantName || '—'}</Cell>
                <Cell className="max-w-xs">{itemsText(combo)}</Cell>
                <Cell className="whitespace-nowrap">
                  <Two
                    top={rupees(combo.pricePaise)}
                    bottom={
                      combo.separatePaise > combo.pricePaise && (
                        <>
                          <s>{rupees(combo.separatePaise)}</s> <span className="text-emerald-700">save {rupees(combo.separatePaise - combo.pricePaise)}</span>
                        </>
                      )
                    }
                  />
                </Cell>
                <Cell>
                  <div className="flex flex-wrap gap-1">
                    <Pill tone={combo.isActive ? 'green' : 'grey'}>{combo.isActive ? 'Active' : 'Inactive'}</Pill>
                    <Schedule combo={combo} now={now} />
                    {combo.problems.length > 0 && <Pill tone="amber">Not available</Pill>}
                  </div>
                </Cell>
                <Cell className="whitespace-nowrap">{day(combo.createdAt)}</Cell>
                <Cell>
                  <div className="flex items-center justify-end gap-1">
                    <button type="button" disabled={busy} className={smallButton} onClick={() => switchCombo(combo)}>
                      {combo.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <IconButton icon={Pencil} label={`Edit ${combo.name}`} onClick={() => setOpen(combo)} />
                    <IconButton icon={Trash2} tone="red" label={`Delete ${combo.name}`} disabled={busy} onClick={() => remove(combo)} />
                  </div>
                </Cell>
              </tr>
              {isOpen && <ComboItems combo={combo} />}
            </Fragment>
          )
        })}
      </TableCard>
      {open && <ComboWindow combo={open === 'new' ? undefined : open} restaurants={restaurants} onClose={() => setOpen(undefined)} onSaved={reload} />}
    </div>
  )
}

const ComboItems = ({ combo }: { combo: ComboDto }) => (
  <tr className="bg-slate-50">
    <td colSpan={7} className="space-y-3 px-16 py-4 text-sm">
      {combo.description && <p className="text-slate-600">{combo.description}</p>}
      <table>
        <thead className="text-left text-xs text-slate-500 uppercase">
          <tr>
            {['Dish', 'Variant', 'Qty', 'Normal price each'].map((label) => (
              <th key={label} className="py-1 pr-8">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {combo.lines.map((line) => (
            <tr key={`${line.itemId} ${line.sizeName}`}>
              <td className="py-1 pr-8 text-slate-800">{line.name}</td>
              <td className="py-1 pr-8 text-slate-500">{line.sizeName || '—'}</td>
              <td className="py-1 pr-8">{line.quantity}</td>
              <td className="py-1">{line.pricePaise ? rupees(line.pricePaise) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {combo.problems.length > 0 && (
        <div className="text-xs text-amber-700">
          <p>Not available because:</p>
          {combo.problems.map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
      )}
    </td>
  </tr>
)
