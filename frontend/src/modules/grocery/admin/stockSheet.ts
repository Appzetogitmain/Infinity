import { STOCK_ROWS, stockListSchema, STOCK_PAGE, stockResultSchema, type StockResult, type StockRow } from '@shared/contracts/grocery/stock'
import { downloadCsv } from '../../../admin/exports'
import { api } from './parts'

/** Stock as a sheet: download it, change the numbers in a spreadsheet, and upload it again. */

const columns = ['packId', 'store', 'product', 'size', 'sku', 'stock', 'lowStockLevel']

export async function downloadStock(storeId: string) {
  const all: StockRow[] = []
  for (let page = 1; ; page++) {
    const { rows, total } = await api(`/stock?${new URLSearchParams({ page: String(page), ...(storeId ? { storeId } : {}) })}`, stockListSchema)
    all.push(...rows)
    if (page * STOCK_PAGE >= total) break
  }
  downloadCsv(
    `stock-${new Date().toISOString().slice(0, 10)}`,
    columns,
    all.map((row) => [row.packId, row.storeName, row.productName, row.packLabel, row.sku, row.stock ?? '', row.lowStockAt ?? ''])
  )
}

/** The cells of a CSV file. A cell in quotes may hold commas, line ends and doubled quotes. */
export function readCsv(text: string) {
  const rows: string[][] = [['']]
  let quoted = false
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < clean.length; i++) {
    const char = clean[i]!
    const row = rows.at(-1)!
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char
      else if (clean[i + 1] === '"') row[row.length - 1] += clean[i++]!
      else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') row.push('')
    else if (char === '\n') rows.push([''])
    else row[row.length - 1] += char
  }
  return rows.map((row) => row.map((cell) => cell.trim()))
}

/** An empty cell is "not counted". A cell that is not a number is sent as it is, so the server says what is wrong. */
const numberIn = (cell: string) => (cell === '' ? null : Number.isNaN(Number(cell)) ? cell : Number(cell))

/** What the sheet asks for, with the line each row is on. */
export function changesIn(text: string) {
  const [head = [], ...lines] = readCsv(text)
  const place = (name: string) => head.findIndex((cell) => cell.toLowerCase() === name.toLowerCase())
  const [pack, sku, stock, low] = [place('packId'), place('sku'), place('stock'), place('lowStockLevel')]
  if (stock < 0 || (pack < 0 && sku < 0)) {
    throw new Error("The sheet needs a 'stock' column and a 'packId' or 'sku' column. Download the sheet first to get the right format.")
  }
  const cell = (line: string[], at: number) => (at < 0 ? '' : (line[at] ?? ''))
  return lines.flatMap((line, i) => {
    const packId = cell(line, pack)
    const code = cell(line, sku)
    if (!packId && !code) return []
    const change = { ...(packId ? { packId } : { sku: code }), set: numberIn(cell(line, stock)), ...(low < 0 ? {} : { lowStockAt: numberIn(cell(line, low)) }) }
    return [{ line: i + 2, change }]
  })
}

/** Sends a sheet in parts, as large as one request may be. The problems name the line of the sheet. */
export async function uploadStock(file: File, storeId: string): Promise<StockResult> {
  const rows = changesIn(await file.text())
  if (!rows.length) throw new Error('No rows were found in this sheet.')
  const answer: StockResult = { changed: 0, problems: [] }
  for (let start = 0; start < rows.length; start += STOCK_ROWS) {
    const part = rows.slice(start, start + STOCK_ROWS)
    const body = { source: 'sheet', rows: part.map(({ change }) => change), ...(storeId ? { storeId } : {}) }
    const { changed, problems } = await api('/stock', stockResultSchema, { method: 'POST', body })
    answer.changed += changed
    answer.problems.push(...problems.map(({ row, problem }) => ({ row: part[row - 1]!.line, problem })))
  }
  return answer
}
