/** Opens the print window with one table, where it can be printed or saved as a PDF. */
export function printTable(title: string, columns: string[], rows: string[][]) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  document.body.append(frame)
  const page = frame.contentDocument
  const view = frame.contentWindow
  if (!page || !view) return frame.remove()

  // Built as text nodes, so a name with < or & in it is shown and never run.
  const add = (parent: HTMLElement, tag: string, text = '') => {
    const element = page.createElement(tag)
    element.textContent = text
    parent.append(element)
    return element
  }
  page.title = title
  add(page.head, 'style', 'body{font:12px sans-serif}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:6px;text-align:left}th{background:#f1f5f9}')
  add(page.body, 'h1', title)
  add(page.body, 'p', `Generated on ${new Date().toLocaleDateString('en-IN', { dateStyle: 'long' })}`)
  const table = add(page.body, 'table')
  const line = (parent: HTMLElement, tag: string, cells: string[]) => {
    const row = add(parent, 'tr')
    cells.forEach((cell) => add(row, tag, cell))
  }
  line(add(table, 'thead'), 'th', columns)
  const body = add(table, 'tbody')
  rows.forEach((row) => line(body, 'td', row))

  view.addEventListener('afterprint', () => frame.remove())
  view.focus()
  view.print()
}

/** A spreadsheet runs a cell that starts with one of these as a formula, and customers choose their own names. */
const csvCell = (value: string | number) => {
  const text = typeof value === 'number' ? String(value) : /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Saves rows as a file that Excel and Google Sheets open. Built in the browser, so it holds what is on the page. */
export function downloadCsv(file: string, columns: string[], rows: (string | number)[][]) {
  const lines = [columns, ...rows].map((row) => row.map(csvCell).join(','))
  // The mark at the start tells Excel the file is UTF-8, so names in Hindi stay readable.
  const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${file}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
