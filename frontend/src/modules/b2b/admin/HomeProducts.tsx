import { useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { b2bStockItemSchema, type B2bAdminProduct, type B2bSettings, type B2bStockItem } from '@shared/contracts/b2b'
import { box, button, IconButton, Panel, Pill, Thumb } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees } from './api'
import { fetchProducts } from './Products'
import type { Change } from './Settings'

const fetchAll = async () => {
  const [items, sold] = await Promise.all([api('/stock', z.array(b2bStockItemSchema)), fetchProducts()])
  return { items, sold }
}

type Props = { form: B2bSettings; change: Change }
/** The products the admin puts on the first page of the app, in this order. */
export function HomeProducts(props: Props) {
  const state = useLoad(fetchAll)
  return <LoadState {...state}>{(data) => <Chosen {...props} {...data} />}</LoadState>
}

function Chosen({ form, change, items, sold }: Props & { items: B2bStockItem[]; sold: B2bAdminProduct[] }) {
  const [adding, setAdding] = useState('')
  const ids = form.homeItemIds
  const save = (homeItemIds: string[]) => change({ homeItemIds })
  const move = (from: number, by: 1 | -1) => {
    const next = [...ids]
    const [one] = next.splice(from, 1)
    if (one) next.splice(from + by, 0, one)
    save(next)
  }
  const left = items.filter(({ id }) => !ids.includes(id))
  const section = form.sections.find(({ key }) => key === 'featured')
  return (
    <Panel title="Products on the home page" note={`They show under "${section?.title ?? ''}", in this order. A buyer sees one as soon as a supplier has it on sale, from the supplier with the lowest price.`}>
      {!section?.isShown && <p role="alert" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">This part is switched off under Sections and words, so the products do not show.</p>}
      <div className="space-y-3">
        {ids.map((id, i) => {
          const item = items.find((one) => one.id === id)
          if (!item) return null
          const isOnSale = item.isActive && sold.some((p) => p.stockItemId === id && p.isActive && p.stock >= p.moq)
          return (
            <div key={id} className="flex items-center gap-3">
              <IconButton icon={ArrowUp} tone="grey" label={`Move ${item.name} up`} disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton icon={ArrowDown} tone="grey" label={`Move ${item.name} down`} disabled={i === ids.length - 1} onClick={() => move(i, 1)} />
              <Thumb src={item.images[0] ?? ''} name={item.name} />
              <div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium text-slate-900">{item.name}</p><p className="text-xs text-slate-500">{item.categoryName} · {rupees(item.pricePaise)} / {item.unit}</p></div>
              {isOnSale ? <Pill tone="green">Shows in the app</Pill> : <Pill tone="amber">No supplier sells it yet</Pill>}
              <IconButton icon={Trash2} tone="red" label={`Take ${item.name} off the home page`} onClick={() => save(ids.filter((one) => one !== id))} />
            </div>
          )
        })}
        {!ids.length && <p className="text-sm text-slate-500">No products chosen yet.</p>}
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <select aria-label="Product to add" className={`${box} max-w-md`} value={adding} onChange={(e) => setAdding(e.target.value)}>
          <option value="">{left.length ? 'Choose a product' : items.length ? 'All products are chosen' : 'Add products under Our Products first'}</option>
          {left.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button type="button" className={button} disabled={!adding || ids.length >= 30} onClick={() => { save([...ids, adding]); setAdding('') }}>Show on home page</button>
      </div>
    </Panel>
  )
}
