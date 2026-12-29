import { useState } from 'react'
import { shopItemSchema, type SaleKind, type ShopItemDto } from '@shared/contracts/beauty'
import { rupees } from '../../../admin/kit'
import { ActionError, box, Cell, Field, Pill, PillTabs, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

const fetchItems = () => api('/items', shopItemSchema.array())
const tabNames: [SaleKind, string][] = [['product', 'Products'], ['course', 'Courses'], ['plan', 'Packages']]

/** What the salons sell. The salon sets everything in the Vendor app; an admin can write the description too. */
export function ItemsPage() {
  const state = useLoad(fetchItems)
  return <LoadState {...state}>{(items) => <List items={items} onDone={state.reload} />}</LoadState>
}

function List({ items, onDone }: { items: ShopItemDto[]; onDone: () => Promise<void> }) {
  const [tab, setTab] = useState<SaleKind>('product')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<ShopItemDto>()
  const query = search.trim().toLowerCase()
  const rows = items.filter(({ kind, name, salonName }) => kind === tab && `${name} ${salonName}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabNames.map(([value, label]) => ({ value, label, count: items.filter(({ kind }) => kind === value).length }))} />
      <Toolbar note="Salons add these in the Vendor app. Here you can write or correct the description that customers see.">
        <SearchBox label="Search by name or salon" value={search} onChange={setSearch} />
      </Toolbar>
      <TableCard columns={['Name', 'Salon', 'Price', 'Description', 'On Sale', 'Action']} isEmpty={!rows.length} empty="Nothing found" footer={pager}>
        {shown.map((item) => (
          <tr key={item.id}>
            <Cell>
              <div className="flex items-center gap-3"><Thumb src={item.image} name={item.name} /><span className="font-semibold text-slate-900">{item.name}</span></div>
            </Cell>
            <Cell>{item.salonName}</Cell>
            <Cell>{item.pricePaise ? rupees(item.pricePaise) : 'Free'}</Cell>
            <Cell>{item.description ? <p className="line-clamp-2 max-w-sm">{item.description}</p> : <span className="text-amber-700">Not written yet</span>}</Cell>
            <Cell><Pill tone={item.isActive ? 'green' : 'amber'}>{item.isActive ? 'Yes' : 'No'}</Pill></Cell>
            <Cell><button type="button" aria-label={`Edit the description of ${item.name}`} className={smallButton} onClick={() => setOpen(item)}>Edit</button></Cell>
          </tr>
        ))}
      </TableCard>
      {open && <Describe key={open.id} item={open} onClose={() => setOpen(undefined)} onDone={onDone} />}
    </div>
  )
}

function Describe({ item, onClose, onDone }: { item: ShopItemDto; onClose: () => void; onDone: () => Promise<void> }) {
  const [description, setDescription] = useState(item.description)
  const { run, busy, error } = useAction()
  const save = () =>
    run(async () => {
      await api(`/items/${item.kind}/${item.id}`, shopItemSchema, { method: 'PATCH', body: { description: description.trim() } })
      await onDone()
      onClose()
    })
  return (
    <Window title={item.name} note={item.salonName} onClose={onClose} isBlocked={busy || description.trim() === item.description} onSubmit={() => void save()} submit="Save description">
      <Field label="Description" note="The salon can change it again in the Vendor app. Do not promise to treat or heal.">
        <textarea rows={5} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}
