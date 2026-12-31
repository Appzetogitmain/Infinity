import { useState } from 'react'
import { z } from 'zod'
import { b2bAdminProductSchema, type B2bAdminProduct } from '@shared/contracts/b2b'
import { ActionError, Cell, SearchBox, Switch, TableCard, Thumb, Toolbar, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, has, rupees, tell } from './api'

export const fetchProducts = () => api('/products', z.array(b2bAdminProductSchema))
/** The stock of suppliers and the price they set for buyers. */
export function ProductsPage() {
  const state = useLoad(fetchProducts)
  return <LoadState {...state}>{(products) => <Products products={products} reload={state.reload} />}</LoadState>
}

function Products({ products, reload }: { products: B2bAdminProduct[]; reload: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const rows = products.filter((p) => has(query, p.name, p.brand, p.supplier.name, p.hsn))
  const { shown, pager } = usePager(rows)
  const feature = (p: B2bAdminProduct, isFeatured: boolean) =>
    run(async () => {
      await tell(`/products/${p.id}`, { isFeatured }, 'PUT')
      await reload()
    })
  return (
    <div className="space-y-6">
      <Toolbar note="What suppliers bought from Infinity and sell to buyers, with their own price and minimum order.">
        <SearchBox label="Product, supplier or HSN" value={query} onChange={setQuery} />
      </Toolbar>
      <ActionError error={error} />
      <TableCard columns={['Product', 'Supplier', 'Bought at', 'Sells at', 'Minimum', 'Bought', 'Sold', 'Stock', 'Shown', 'Featured']} isEmpty={!rows.length} empty="No supplier has goods yet" emptyNote="They show here when a supplier confirms a purchase as received." footer={pager}>
        {shown.map((p) => (
          <tr key={p.id} className="hover:bg-slate-50/80">
            <Cell>
              <div className="flex items-center gap-3">
                <Thumb src={p.images[0] ?? ''} name={p.name} />
                <div><p className="font-medium text-slate-900">{p.name}</p><p className="text-xs text-slate-500">{p.categoryName}</p></div>
              </div>
            </Cell>
            <Cell>{p.supplier.name}</Cell>
            <Cell>{rupees(p.buyPricePaise)}</Cell>
            <Cell>{rupees(p.pricePaise)} / {p.unit}</Cell>
            <Cell>{p.moq.toLocaleString('en-IN')}</Cell>
            <Cell>{p.boughtCount.toLocaleString('en-IN')}</Cell>
            <Cell>{p.soldCount.toLocaleString('en-IN')}</Cell>
            <Cell className={p.stock < p.moq ? 'text-rose-600' : ''}>{p.stock.toLocaleString('en-IN')}</Cell>
            <Cell>{p.isActive ? 'Yes' : 'No'}</Cell>
            <Cell><Switch on={p.isFeatured} label={`${p.name} is featured`} disabled={busy} onChange={(isFeatured) => void feature(p, isFeatured)} /></Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}
