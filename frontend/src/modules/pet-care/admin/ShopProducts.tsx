import { useState } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { sizeNames, speciesNames } from '@shared/contracts/pet-care'
import { adminProductSchema, categoryNames, lifeStageNames, productStatuses, type AdminProduct } from '@shared/contracts/pet-care/shop'
import { ActionError, AddButton, box, button, Cell, Field, PillTabs, plainButton, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Facts, has, right } from './Orders'
import { api, dateTime, StatusPill, Two } from './parts'
import { ProductForm } from './ShopProductsForm'

type Status = (typeof productStatuses)[number]
const fetchProducts = () => api('/shop/products', z.array(adminProductSchema))
const tabWords: Record<Status, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Refused' }
const nothing: Record<Status, string> = { pending: 'No product is waiting for you', approved: 'No product is in the shop yet', rejected: 'No product was refused' }

/** The products all sellers share. A seller suggests one, and customers see it after the approval. */
export function ShopProductsPage() {
  const state = useLoad(fetchProducts)
  const [tab, setTab] = useState<Status>('pending')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const [editing, setEditing] = useState<AdminProduct | 'new'>()
  const found = (state.data ?? []).filter((p) => p.status === tab && has(search, p.name, p.brand, p.suggestedBy, categoryNames[p.category], ...p.variants.map(({ barcode }) => barcode)))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {(products) => (
        <div className="space-y-6">
          <Toolbar note="One product is one record for all sellers. Check the words, the photos and the barcode before you approve it.">
            <SearchBox label="Search by name, brand, seller or barcode" value={search} onChange={setSearch} />
            <AddButton label="Add Product" onClick={() => setEditing('new')} />
          </Toolbar>
          <PillTabs value={tab} onChange={setTab} tabs={productStatuses.map((value) => ({ value, label: tabWords[value], count: products.filter(({ status }) => status === value).length }))} />
          <TableCard columns={['Product', 'Kind', 'Sizes', 'Suggested by', 'Sellers’ prices', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search ? 'Nothing matches your search' : nothing[tab]} footer={pager}>
            {shown.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/80">
                <Cell>
                  <div className="flex items-center gap-3">
                    <Thumb src={p.images[0] ?? ''} name={p.name} />
                    <Two top={p.name} bottom={p.brand} />
                  </div>
                </Cell>
                <Cell><Two top={categoryNames[p.category]} bottom={p.species.map((one) => speciesNames[one]).join(', ')} /></Cell>
                <Cell>{p.variants.length}</Cell>
                <Cell><Two top={p.suggestedBy || 'Our team'} bottom={dateTime(p.createdAt)} /></Cell>
                <Cell>{p.offers}</Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(p.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && !editing && <ProductWindow key={opened.id} product={opened} onClose={() => setOpen(undefined)} onEdit={() => setEditing(opened)} onChanged={state.reload} />}
          {editing && <ProductForm product={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} onSaved={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const span = (range: { min: number; max: number } | null, by: number, unit: string) => (range ? `${range.min / by} to ${range.max / by} ${unit}` : '')
const sizeLine = ({ name, colour, size, barcode, netGrams, neckMm, petGrams, lengthCm }: AdminProduct['variants'][number]) =>
  [
    name, colour, size && `size ${size}`, netGrams && `${netGrams / 1000} kg`, neckMm && `neck ${span(neckMm, 10, 'cm')}`, lengthCm && `length ${span(lengthCm, 1, 'cm')}`, petGrams && `pets of ${span(petGrams, 1000, 'kg')}`,
    barcode ? `barcode ${barcode}` : 'no barcode',
  ].filter(Boolean).join(', ')

function ProductWindow({ product: p, onClose, onEdit, onChanged }: { product: AdminProduct; onClose: () => void; onEdit: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState<string>()
  const answer = async (decision: Decision) => {
    const isDone = await run(async () => {
      try {
        await api(`/shop/products/${p.id}/decision`, adminProductSchema, { method: 'POST', body: decision })
      } finally {
        await onChanged()
      }
    })
    if (isDone) onClose()
  }
  return (
    <Window wide title={p.name} note={`${p.brand}, sent ${dateTime(p.createdAt)} by ${p.suggestedBy || 'our team'}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill value={p.status} />
        {p.rejectionReason && <span className="text-xs text-rose-600">{p.rejectionReason}</span>}
      </div>
      {p.images.length > 0 && <div className="flex flex-wrap gap-3">{p.images.map((image) => <Thumb key={image} src={image} name={p.name} className="size-28" />)}</div>}
      <Facts
        facts={[
          ['Kind', categoryNames[p.category]], ['Animals', p.species.map((one) => speciesNames[one]).join(', ')],
          ['Breed sizes', p.sizes.map((one) => sizeNames[one]).join(', ') || 'All'], ['Ages', p.stages.map((one) => lifeStageNames[one]).join(', ') || 'All'],
          ['About', p.about], ['Ingredients', p.ingredients], ['Allergens', p.kind === 'food' ? p.allergens.join(', ') || 'None marked' : ''],
          ['Material', p.material], ['Chewing', p.chewStrength], ['Washable', p.kind === 'accessory' ? (p.isWashable ? 'Yes' : 'No') : ''],
          ['Small parts', p.hasSmallParts ? 'Yes, owners of small pets see a choking warning' : ''], ['Size guide', p.sizeGuide], ['Safety note', p.safetyNote],
          ['Sizes', p.variants.map(sizeLine).join('\n')], ['Sellers’ prices', String(p.offers)],
        ]}
      />
      <div className="space-y-3 border-t border-slate-200 pt-4">
        {reason !== undefined && (
          <Field label="Reason" note={p.status === 'approved' ? 'Customers do not see the product any more. Orders that were made go on.' : 'The seller reads this and can send it again.'}>
            <textarea autoFocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
          </Field>
        )}
        <ActionError error={error} />
        <div className="flex flex-wrap justify-end gap-3">
          {reason !== undefined ? (
            <>
              <button type="button" className={plainButton} onClick={() => setReason(undefined)}>Back</button>
              <button type="button" className={button} disabled={busy || reason.trim().length < 3} onClick={() => void answer({ decision: 'reject', reason: reason.trim() })}>{busy ? 'Saving…' : 'Refuse Product'}</button>
            </>
          ) : (
            <>
              <button type="button" className={plainButton} disabled={busy} onClick={onEdit}>Edit</button>
              {p.status !== 'rejected' && <button type="button" className={plainButton} disabled={busy} onClick={() => setReason('')}>{p.status === 'approved' ? 'Take out of the shop' : 'Refuse'}</button>}
              {p.status !== 'approved' && <button type="button" className={button} disabled={busy} onClick={() => void answer({ decision: 'approve' })}>{busy ? 'Saving…' : 'Approve Product'}</button>}
            </>
          )}
        </div>
      </div>
    </Window>
  )
}
