import { useCallback, useState } from 'react'
import { AlertTriangle, Boxes, CircleSlash, Download, Package, Upload } from 'lucide-react'
import {
  STOCK_PAGE, stockListSchema, stockResultSchema, type StockChange, type StockFilter, type StockListDto, type StockResult, type StockRow,
} from '@shared/contracts/grocery/stock'
import { ActionError, button, card, control, plainButton, SearchBox, TableCard, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { Pages, useList, useSettled } from './catalogParts'
import { StockHistory, StockRowLine, type Draft } from './CatalogStockRow'
import { api } from './parts'
import { fetchSellers } from './SellerParts'
import { downloadStock, uploadStock } from './stockSheet'

const filters: Record<StockFilter, string> = { attention: 'Low or out', in: 'In stock', low: 'Low', out: 'Out of stock', untracked: 'Not tracked' }

export const StockPage = () => <Stock />
export const LowStockPage = () => <Stock key="low" first="low" />
export const OutOfStockPage = () => <Stock key="out" first="out" />

/** What was typed in a row and is not saved yet, or undefined when it is the same as before. */
function changeOf(row: StockRow, draft?: Draft): StockChange | undefined {
  if (!draft) return undefined
  const typed = (text: string | undefined, now: number | null) => (text === undefined || text === (now ?? '').toString() ? undefined : text === '' ? null : Number(text))
  const set = typed(draft.stock, row.stock)
  const lowStockAt = typed(draft.low, row.lowStockAt)
  if (set === undefined && lowStockAt === undefined) return undefined
  return { packId: row.packId, ...(set === undefined ? {} : { set }), ...(lowStockAt === undefined ? {} : { lowStockAt }) }
}

/** Units on hand for every pack size of every seller. */
function Stock({ first = '' }: { first?: StockFilter | '' }) {
  const [search, setSearch] = useState('')
  const [storeId, setStore] = useState('')
  const [status, setStatus] = useState(first)
  const [page, setPage] = useState(1)
  const query = useSettled(search)
  const fetchPage = useCallback(
    () =>
      api(
        `/stock?${new URLSearchParams({ page: String(page), ...(query ? { search: query } : {}), ...(storeId ? { storeId } : {}), ...(status ? { status } : {}) })}`,
        stockListSchema
      ),
    [query, storeId, status, page]
  )
  const list = useList(fetchPage)
  const sellers = useLoad(fetchSellers)
  const { run, busy, error } = useAction()
  const [result, setResult] = useState<StockResult>()
  /** Another list starts on its first page. */
  const from = (change: () => void) => {
    change()
    setPage(1)
  }

  const send = (source: 'manual' | 'bulk', rows: StockChange[]) =>
    run(async () => {
      const answer = await api('/stock', stockResultSchema, { method: 'POST', body: { source, rows } })
      setResult(answer.problems.length || rows.length > 1 ? answer : undefined)
      await list.reload()
    })
  const upload = (file: File) =>
    void run(async () => {
      setResult(await uploadStock(file, storeId))
      await list.reload()
    })

  const summary = list.data?.summary
  const tiles = [
    { value: '' as const, label: 'Products & sizes', count: summary?.all, Icon: Boxes, tone: 'text-slate-400' },
    { value: 'attention' as const, label: 'Need attention', count: summary && summary.low + summary.out, Icon: AlertTriangle, tone: 'text-amber-600' },
    { value: 'out' as const, label: 'Out of stock', count: summary?.out, Icon: CircleSlash, tone: 'text-rose-600' },
    { value: 'untracked' as const, label: 'Not tracked', count: summary?.untracked, Icon: Package, tone: 'text-slate-400' },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600">
          Units on hand for every product and size. An order takes stock off the size bought; a cancel puts it back. Leave a count empty to sell without a
          limit. Type the new numbers, then press Save or Enter.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void run(() => downloadStock(storeId))} className={plainButton}>
            <Download className="size-4" /> Download sheet
          </button>
          <label className={`${button} cursor-pointer focus-within:ring-2`}>
            <Upload className="size-4" /> Upload sheet
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                // Emptied, so the same file can be chosen again after it was corrected.
                e.target.value = ''
                if (file) upload(file)
              }}
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ value, label, count, Icon, tone }) => (
          <button
            key={label}
            type="button"
            aria-pressed={status === value}
            onClick={() => from(() => setStatus(value))}
            className={`${card} flex items-center gap-3 px-4 py-3 text-left ${status === value ? 'border-slate-900' : 'hover:border-slate-300'}`}
          >
            <Icon className={`size-5 shrink-0 ${tone}`} />
            <span>
              <span className="block text-xl font-semibold text-slate-900">{count?.toLocaleString('en-IN') ?? '…'}</span>
              <span className="text-xs text-slate-500">{label}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="min-w-60 flex-1">
          <SearchBox label="Search product, size, SKU or category" value={search} onChange={(value) => from(() => setSearch(value))} />
        </div>
        <select aria-label="Seller" value={storeId} onChange={(e) => from(() => setStore(e.target.value))} className={control}>
          <option value="">All sellers</option>
          {sellers.data?.map((seller) => (
            <option key={seller.id} value={seller.id}>
              {seller.name}
            </option>
          ))}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => from(() => setStatus(e.target.value as StockFilter | ''))} className={control}>
          <option value="">Every status</option>
          {(Object.keys(filters) as StockFilter[]).map((value) => (
            <option key={value} value={value}>
              {filters[value]}
            </option>
          ))}
        </select>
      </div>

      <ActionError error={error} />
      {result && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${result.problems.length ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
          <p className="font-medium">
            {result.changed.toLocaleString('en-IN')} saved{result.problems.length > 0 && `, ${result.problems.length.toLocaleString('en-IN')} not saved`}.
          </p>
          {result.problems.slice(0, 10).map(({ row, problem }) => (
            <p key={row}>
              Row {row}: {problem}
            </p>
          ))}
        </div>
      )}
      <LoadState {...list}>
        {(data) => (
          <StockTable
            // What was typed belongs to the rows that were shown.
            key={`${query}|${storeId}|${status}|${page}`}
            list={data}
            busy={busy}
            isFiltered={Boolean(query || storeId || status)}
            onSend={send}
            footer={<Pages page={page} size={STOCK_PAGE} total={data.total} onPage={setPage} />}
          />
        )}
      </LoadState>
    </div>
  )
}

function StockTable({
  list,
  busy,
  isFiltered,
  onSend,
  footer,
}: {
  list: StockListDto
  busy: boolean
  isFiltered: boolean
  onSend: (source: 'manual' | 'bulk', rows: StockChange[]) => Promise<boolean>
  footer: React.ReactNode
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [chosen, setChosen] = useState<string[]>([])
  const [bulk, setBulk] = useState({ mode: 'add' as 'add' | 'set', value: '' })
  const [history, setHistory] = useState<StockRow>()

  const { rows } = list
  const selected = rows.filter((row) => chosen.includes(row.packId))
  const isAll = rows.length > 0 && selected.length === rows.length
  const unsaved = rows.flatMap((row) => changeOf(row, drafts[row.packId]) ?? [])
  const drop = (...ids: string[]) => setDrafts((now) => Object.fromEntries(Object.entries(now).filter(([id]) => !ids.includes(id))))

  const save = async (changes: StockChange[]) => {
    if (await onSend('manual', changes)) drop(...changes.flatMap((change) => change.packId ?? []))
  }
  const runBulk = async () => {
    const value = Number(bulk.value)
    if (await onSend('bulk', selected.map(({ packId }) => ({ packId, [bulk.mode]: value })))) {
      setChosen([])
      setBulk({ ...bulk, value: '' })
    }
  }

  return (
    <>
      {selected.length > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void runBulk()
          }}
          className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white"
        >
          <span className="font-medium">{selected.length} selected</span>
          <select aria-label="Bulk action" value={bulk.mode} onChange={(e) => setBulk({ ...bulk, mode: e.target.value as 'add' | 'set' })} className="rounded-md bg-white px-2 py-1 text-slate-900">
            <option value="add">Add (use - to remove)</option>
            <option value="set">Set stock to</option>
          </select>
          <input
            type="number"
            required
            step={1}
            min={bulk.mode === 'set' ? 0 : -100_000}
            max={100_000}
            aria-label="Quantity"
            value={bulk.value}
            onChange={(e) => setBulk({ ...bulk, value: e.target.value })}
            className="w-24 rounded-md bg-white px-2 py-1 text-slate-900"
          />
          <button type="submit" disabled={busy} className="rounded-md bg-white px-3 py-1 font-semibold text-slate-900 disabled:opacity-60">
            Apply
          </button>
          <button type="button" onClick={() => setChosen([])} className="ml-auto text-white/70 hover:text-white">
            Clear
          </button>
        </form>
      )}

      {rows.length > 0 && (
        <label className="flex w-fit items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={isAll} onChange={() => setChosen(isAll ? [] : rows.map((row) => row.packId))} /> Select all on this page
        </label>
      )}
      <TableCard
        columns={['', 'Product', 'Size', 'SKU', 'In stock', 'Low at', 'Status', { label: 'Action', className: 'text-right' }]}
        isEmpty={!rows.length}
        empty={isFiltered ? 'Nothing matches these filters' : 'No products yet'}
        emptyNote={isFiltered ? 'Clear the search or pick another status.' : 'Products added by sellers appear here.'}
        footer={footer}
      >
        {rows.map((row) => {
          const change = changeOf(row, drafts[row.packId])
          return (
            <StockRowLine
              key={row.packId}
              row={row}
              draft={drafts[row.packId]}
              isChanged={Boolean(change)}
              isChosen={chosen.includes(row.packId)}
              busy={busy}
              onChoose={() => setChosen(chosen.includes(row.packId) ? chosen.filter((id) => id !== row.packId) : [...chosen, row.packId])}
              onDraft={(part) => setDrafts({ ...drafts, [row.packId]: { ...drafts[row.packId], ...part } })}
              onSave={() => (change ? void save([change]) : drop(row.packId))}
              onUndo={() => drop(row.packId)}
              onAdd={() => void onSend('manual', [{ packId: row.packId, add: 10 }]).then((isSaved) => isSaved && drop(row.packId))}
              onHistory={() => setHistory(row)}
            />
          )
        })}
      </TableCard>

      {unsaved.length > 0 && (
        <div className="sticky bottom-4 z-40 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-xl">
          <span>
            <b>
              {unsaved.length} unsaved change{unsaved.length === 1 ? '' : 's'}
            </b>
            <span className="ml-2 text-white/60">Edited rows are highlighted.</span>
          </span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setDrafts({})} className="rounded-lg px-3 py-1.5 text-white/80 hover:bg-white/10">
              Discard
            </button>
            <button type="button" disabled={busy} onClick={() => void save(unsaved)} className="rounded-lg bg-white px-4 py-1.5 font-semibold text-slate-900 disabled:opacity-60">
              Save all
            </button>
          </span>
        </div>
      )}
      {history && <StockHistory row={history} onClose={() => setHistory(undefined)} />}
    </>
  )
}
