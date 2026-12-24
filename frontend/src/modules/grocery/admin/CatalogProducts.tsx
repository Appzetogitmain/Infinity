import { useCallback, useState } from 'react'
import { Eye, Pencil, Trash2 } from 'lucide-react'
import { productSchema } from '@shared/contracts/grocery'
import { adminProductsSchema, PRODUCT_PAGE, removedSchema, type AdminProductDto } from '@shared/contracts/grocery/products'
import { AddButton, Cell, control, IconButton, Pill, SearchBox, TableCard, Thumb, Toolbar, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ProductForm } from './CatalogProductForm'
import { fetchCategories, Pages, useList, useSettled } from './catalogParts'
import { api, Note, rupees } from './parts'
import { ApprovalPill, ConfirmWindow, fetchSellers, shortId } from './SellerParts'

/** What the forms and filters choose from. */
const fetchChoices = async () => {
  const [sellers, categories] = await Promise.all([fetchSellers(), fetchCategories()])
  return { sellers: sellers.sort((a, b) => a.name.localeCompare(b.name)), categories }
}

type Open = { action: 'add' } | { action: 'view' | 'edit' | 'delete'; product: AdminProductDto }

export function ProductsPage() {
  const choices = useLoad(fetchChoices)
  const [search, setSearch] = useState('')
  const [storeId, setStore] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Open>()
  const [notice, setNotice] = useState('')
  const query = useSettled(search)
  const fetchPage = useCallback(
    () => api(`/catalog/products?${new URLSearchParams({ ...(query ? { search: query } : {}), ...(storeId ? { storeId } : {}), page: String(page) })}`, adminProductsSchema),
    [query, storeId, page]
  )
  const list = useList(fetchPage)
  const close = () => setOpen(undefined)

  return (
    <LoadState {...choices}>
      {({ sellers, categories }) => (
        <div className="space-y-6">
          <Toolbar note={<>Product List {list.data && <Pill>{list.data.total.toLocaleString('en-IN')}</Pill>}</>}>
            <SearchBox
              label="Search products"
              value={search}
              onChange={(value) => {
                setSearch(value)
                setPage(1)
              }}
            />
            <select
              aria-label="Seller"
              value={storeId}
              onChange={(e) => {
                setStore(e.target.value)
                setPage(1)
              }}
              className={control}
            >
              <option value="">All Sellers</option>
              {sellers.map((seller) => (
                <option key={seller.id} value={seller.id}>
                  {seller.name}
                </option>
              ))}
            </select>
            {sellers.length > 0 && categories.length > 0 && <AddButton label="Add Product" onClick={() => setOpen({ action: 'add' })} />}
          </Toolbar>
          {(!sellers.length || !categories.length) && <Note>Add a seller and a category first. Then you can add products.</Note>}
          {notice && <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800">{notice}</p>}
          <LoadState {...list}>
            {({ rows, total }) => (
              <TableCard
                columns={['SL', 'Image', 'Title', 'Seller', 'Category', 'Status', { label: 'Action', className: 'text-right' }]}
                isEmpty={!rows.length}
                empty="No Data Found"
                emptyNote="No products match your search or seller filter"
                footer={<Pages page={page} size={PRODUCT_PAGE} total={total} onPage={setPage} />}
              >
                {rows.map((product, i) => (
                  <tr key={product.id} className="hover:bg-slate-50/80">
                    <Cell>{(page - 1) * PRODUCT_PAGE + i + 1}</Cell>
                    <Cell>
                      <Thumb src={product.image} name={product.name} className="size-10" />
                    </Cell>
                    <Cell>
                      <p className="font-semibold text-slate-900">{product.name}</p>
                      <p className="text-xs text-slate-500">{product.brand}</p>
                    </Cell>
                    <Cell>{product.storeName}</Cell>
                    <Cell>{product.categoryName}</Cell>
                    <Cell>
                      {product.approvalStatus !== 'approved' ? (
                        <ApprovalPill state={product.approvalStatus} />
                      ) : (
                        <Pill tone={product.isAvailable ? 'green' : 'grey'}>{product.isAvailable ? 'Available' : 'Switched off'}</Pill>
                      )}
                    </Cell>
                    <Cell>
                      <div className="flex justify-end gap-1">
                        <IconButton icon={Eye} label={`View ${product.name}`} onClick={() => setOpen({ action: 'view', product })} />
                        <IconButton icon={Pencil} label={`Edit ${product.name}`} onClick={() => setOpen({ action: 'edit', product })} />
                        <IconButton icon={Trash2} tone="red" label={`Delete ${product.name}`} onClick={() => setOpen({ action: 'delete', product })} />
                      </div>
                    </Cell>
                  </tr>
                ))}
              </TableCard>
            )}
          </LoadState>

          {open?.action === 'view' && <ProductDetails product={open.product} onClose={close} />}
          {(open?.action === 'add' || open?.action === 'edit') && (
            <ProductForm
              product={open.action === 'edit' ? open.product : undefined}
              sellers={sellers}
              categories={categories}
              onClose={close}
              onSave={async (body, id) => {
                await api(id ? `/catalog/products/${id}` : '/catalog/products', productSchema, { method: id ? 'PUT' : 'POST', body })
                await list.reload()
              }}
            />
          )}
          {open?.action === 'delete' && (
            <ConfirmWindow
              title={`Delete ${open.product.name}?`}
              note="A product that was ordered before stays for those orders and is only switched off."
              submit="Delete"
              onClose={close}
              onConfirm={async () => {
                const { deleted } = await api(`/catalog/products/${open.product.id}`, removedSchema, { method: 'DELETE' })
                setNotice(deleted ? '' : `${open.product.name} was ordered before, so it was switched off and not deleted.`)
                await list.reload()
              }}
            />
          )}
        </div>
      )}
    </LoadState>
  )
}

function ProductDetails({ product, onClose }: { product: AdminProductDto; onClose: () => void }) {
  const lines: [string, string][] = [
    ['Seller', product.storeName],
    ['Category', product.categoryName],
    ['Brand', product.brand || 'Not given'],
    ['Price adjustment', product.priceAdjustBps ? `${product.priceAdjustBps > 0 ? '+' : ''}${product.priceAdjustBps / 100}%` : 'None'],
  ]
  return (
    <Window title="Product Details" onClose={onClose}>
      <div className="flex items-center gap-4">
        <Thumb src={product.image} name={product.name} className="size-16" />
        <div>
          <p className="text-base font-semibold text-slate-900">{product.name}</p>
          <p className="text-xs text-slate-500">{shortId(product.id)}</p>
        </div>
        <span className="ml-auto">
          <ApprovalPill state={product.approvalStatus} />
        </span>
      </div>
      <dl className="grid gap-2 sm:grid-cols-2">
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="rounded-xl border border-slate-200 p-4">
        <p className="mb-2 font-semibold text-slate-900">Pack sizes</p>
        {product.packs.map((pack) => (
          <div key={pack.id} className="flex items-center justify-between gap-3 py-1">
            <span>
              {pack.label} <span className="text-xs text-slate-500">{pack.stock === null ? 'not counted' : `${pack.stock} in stock`}</span>
            </span>
            <span className="font-medium">
              {pack.mrpPaise > pack.pricePaise && <s className="mr-2 text-slate-400">{rupees(pack.mrpPaise)}</s>}
              {rupees(pack.pricePaise)}
            </span>
          </div>
        ))}
      </div>
      {product.description && <p className="whitespace-pre-line text-slate-600">{product.description}</p>}
    </Window>
  )
}
