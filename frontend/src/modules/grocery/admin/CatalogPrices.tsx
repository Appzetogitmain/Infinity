import { useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, Undo2 } from 'lucide-react'
import { z } from 'zod'
import { priceHistorySchema, pricePreviewSchema, type PricePreview, type PriceRunDto, type PriceScope } from '@shared/contracts/grocery/price-runs'
import { ActionError, box, button, Cell, Field, Panel, Pill, smallButton, TableCard, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { CategoryOptions, fetchCategories } from './catalogParts'
import { api, dateTime, rupees, toBps } from './parts'
import { ConfirmWindow, fetchSellers } from './SellerParts'

const fetchPage = async () => {
  const [sellers, categories, history] = await Promise.all([fetchSellers(), fetchCategories(), api('/price-runs', priceHistorySchema)])
  return { sellers, categories, history }
}
const doneSchema = z.object({ changed: z.number(), skipped: z.number() })

const quick = [-20, -10, -5, 5, 10, 20]
const percent = (bps: number) => `${bps > 0 ? '+' : ''}${bps / 100}%`
const count = (products: number) => `${products.toLocaleString('en-IN')} ${products === 1 ? 'product' : 'products'}`
const coverOf = ({ storeName, city, categoryName }: Pick<PriceRunDto, 'storeName' | 'city' | 'categoryName'>) =>
  [storeName || 'All sellers', city && `city ${city}`, categoryName && `category ${categoryName}`].filter(Boolean).join(', ')

const noForm = { percent: '', storeId: '', city: '', categoryId: '' }

/** Raises or cuts the prices of many products at once: preview, apply, and undo. */
export function PriceAdjustmentPage() {
  const state = useLoad(fetchPage)
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(noForm)
  /** The preview, and what it was asked for. It is gone when the form changes. */
  const [preview, setPreview] = useState<{ scope: PriceScope; cover: string; result: PricePreview }>()
  const [asking, setAsking] = useState<'apply' | PriceRunDto>()
  const [notice, setNotice] = useState('')
  /** One for each opening of the question, so a double press or a retry is the same run. */
  const key = useRef('')

  const set = (part: Partial<typeof form>) => {
    setForm({ ...form, ...part })
    setPreview(undefined)
  }
  const bps = toBps(form.percent || '0')
  const isValid = bps !== 0 && bps >= -5000 && bps <= 10_000

  return (
    <LoadState {...state}>
      {({ sellers, categories, history }) => {
        const approved = sellers.filter((seller) => seller.approvalStatus === 'approved').sort((a, b) => a.name.localeCompare(b.name))
        const cities = [...new Set(approved.map((seller) => seller.city))].sort()
        const nameOf = (rows: { id: string; name: string }[], id: string) => rows.find((row) => row.id === id)?.name ?? ''

        const look = () =>
          void run(async () => {
            const { storeId, city, categoryId } = form
            const scope: PriceScope = { percentBps: bps, ...(storeId ? { storeId } : {}), ...(city ? { city } : {}), ...(categoryId ? { categoryId } : {}) }
            const result = await api('/price-runs/preview', pricePreviewSchema, { method: 'POST', body: scope })
            setPreview({ scope, result, cover: coverOf({ storeName: nameOf(approved, storeId), city, categoryName: nameOf(categories, categoryId) }) })
            setNotice('')
          })
        const apply = async () => {
          if (!preview) return
          const body = { ...preview.scope, key: key.current, expectedProducts: preview.result.products }
          const { changed, skipped } = await api('/price-runs', doneSchema, { method: 'POST', body })
          setNotice(`${percent(preview.scope.percentBps)} applied to ${count(changed)}${skipped ? `. ${count(skipped)} left as they were` : ''}.`)
          setPreview(undefined)
          setForm(noForm)
          await state.reload()
        }
        const undo = async (run: PriceRunDto) => {
          const { changed, skipped } = await api(`/price-runs/${run.id}/revert`, doneSchema, { method: 'POST' })
          setNotice(`Reverted: ${count(changed)} restored${skipped ? `. ${count(skipped)} edited or removed since and left alone` : ''}.`)
          setPreview(undefined)
          await state.reload()
        }

        return (
          <div className="space-y-6">
            <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p>
                This changes what customers are charged, straight away. The price and the MRP of every pack size move together, so a product that is 20% off
                stays 20% off. Products waiting for approval and sellers that are not approved are not touched. Preview first; a run can be reverted until a
                newer one covers the same products.
              </p>
            </div>
            {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

            <Panel title="Change prices" note="One run can move prices from -50% to +100%. The total change of a product across all runs stays between -90% and +300%.">
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault()
                  look()
                }}
              >
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Change prices by (%)">
                    <input type="number" required min={-50} max={100} step={0.01} placeholder="e.g. 10 or -10" value={form.percent} onChange={(e) => set({ percent: e.target.value })} className={`${box} w-44`} />
                  </Field>
                  {quick.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={form.percent === String(value)}
                      onClick={() => set({ percent: String(value) })}
                      className={`mb-2 rounded-full px-3 py-1.5 text-xs font-semibold ${form.percent === String(value) ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                    >
                      {percent(value * 100)}
                    </button>
                  ))}
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  <Field label="Seller">
                    <select value={form.storeId} onChange={(e) => set({ storeId: e.target.value })} className={box}>
                      <option value="">All sellers</option>
                      {approved.map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="City">
                    <select value={form.city} onChange={(e) => set({ city: e.target.value })} className={box}>
                      <option value="">Every city</option>
                      {cities.map((city) => (
                        <option key={city}>{city}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Category">
                    <select value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })} className={box}>
                      <option value="">Every category</option>
                      <CategoryOptions categories={categories} />
                    </select>
                  </Field>
                </div>
                <ActionError error={error} />
                <div className="flex justify-end">
                  <button type="submit" disabled={busy || !isValid} className={button}>
                    {busy ? 'Working…' : 'Preview'}
                  </button>
                </div>
              </form>
            </Panel>

            {preview && (
              <Panel title={`${percent(preview.scope.percentBps)} on ${preview.cover}`} note={`${count(preview.result.products)}, ${preview.result.packs.toLocaleString('en-IN')} pack sizes would change`}>
                {preview.result.skipped > 0 && (
                  <p className="mb-4 rounded-xl bg-slate-50 p-4 text-xs text-slate-700">
                    {count(preview.result.skipped)} would pass the -90% / +300% total limit or a price limit and are left as they are.
                  </p>
                )}
                {preview.result.samples.length > 0 && (
                  <>
                    <TableCard columns={['Product', 'Seller', 'Customers pay']}>
                      {preview.result.samples.map((sample, i) => (
                        <tr key={i}>
                          <Cell className="font-medium">
                            {sample.name} {sample.packs > 1 && <span className="text-xs text-slate-500">{sample.packs} sizes, the first is shown</span>}
                          </Cell>
                          <Cell>{sample.storeName}</Cell>
                          <Cell>
                            {rupees(sample.pricePaise)} <ArrowRight className="mx-1 inline size-3.5 text-slate-400" /> <b>{rupees(sample.nextPaise)}</b>
                          </Cell>
                        </tr>
                      ))}
                    </TableCard>
                    <p className="mt-2 text-xs text-slate-500">A few products as examples.</p>
                  </>
                )}
                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={!preview.result.products}
                    onClick={() => {
                      key.current = crypto.randomUUID()
                      setAsking('apply')
                    }}
                    className={button}
                  >
                    Apply to {count(preview.result.products)}…
                  </button>
                </div>
              </Panel>
            )}

            {history.standing.length > 0 && (
              <Panel title="Sellers currently on an adjustment" note="What their approved products carry now, so a new run is not stacked blindly on top.">
                <ul className="divide-y divide-slate-100 text-sm">
                  {history.standing.map((row) => (
                    <li key={row.storeId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium text-slate-800">{row.storeName}</span>
                      <span className="flex items-center gap-2">
                        {row.isMixed && <Pill tone="amber">Mixed</Pill>}
                        <b className={row.netBps > 0 ? 'text-rose-600' : 'text-emerald-600'}>{percent(row.netBps)}</b>
                        <span className="text-xs text-slate-500">
                          {row.products} of {count(row.total)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <h2 className="text-lg font-bold text-slate-900">History</h2>
            <TableCard columns={['When', 'Change', 'Covered', 'Products', 'By', 'Status', { label: 'Action', className: 'text-right' }]} isEmpty={!history.runs.length} empty="No adjustment has been run yet">
              {history.runs.map((run) => (
                <tr key={run.id} className="hover:bg-slate-50/80">
                  <Cell className="whitespace-nowrap">{dateTime(run.createdAt)}</Cell>
                  <Cell className={`font-semibold whitespace-nowrap ${run.isUndo ? 'text-slate-500' : run.percentBps > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {run.isUndo && 'Undo of '}
                    {percent(run.percentBps)}
                  </Cell>
                  <Cell>{coverOf(run)}</Cell>
                  <Cell>
                    {run.productsChanged.toLocaleString('en-IN')} {run.productsSkipped > 0 && <span className="text-xs text-slate-500">(+{run.productsSkipped} left)</span>}
                  </Cell>
                  <Cell>{run.by || '-'}</Cell>
                  <Cell>
                    <Pill tone={run.isReverted ? 'grey' : 'green'}>{run.isReverted ? 'Reverted' : run.isUndo ? 'Done' : 'Applied'}</Pill>
                  </Cell>
                  <Cell className="text-right">
                    {run.canRevert && (
                      <button type="button" onClick={() => setAsking(run)} className={`${smallButton} inline-flex items-center gap-1`}>
                        <Undo2 className="size-3.5" /> Revert
                      </button>
                    )}
                  </Cell>
                </tr>
              ))}
            </TableCard>

            {asking === 'apply' && preview && (
              <ConfirmWindow
                title={`Change prices by ${percent(preview.scope.percentBps)}?`}
                note={`${count(preview.result.products)} on ${preview.cover} will be charged ${preview.scope.percentBps > 0 ? 'more' : 'less'} straight away. You can revert this until a newer adjustment covers the same products.`}
                submit="Yes, change prices"
                onClose={() => setAsking(undefined)}
                onConfirm={apply}
              />
            )}
            {typeof asking === 'object' && (
              <ConfirmWindow
                title={`Revert the ${percent(asking.percentBps)} adjustment?`}
                note="Every product it changed goes back to exactly the price it had before. A product whose price was edited since stays as it was edited."
                submit="Revert"
                onClose={() => setAsking(undefined)}
                onConfirm={() => undo(asking)}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}
