import qrcode from 'qrcode-generator'

export type Label = { code: string; lines: string[] }
const SVG = 'http://www.w3.org/2000/svg'

/** Prints labels with a QR code that holds only the code, so a scanner gives exactly what a person would type. */
export function printLabels(labels: Label[]) {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  document.body.append(frame)
  const page = frame.contentDocument
  const view = frame.contentWindow
  if (!page || !view) return frame.remove()
  const style = page.createElement('style')
  style.textContent = 'body{margin:0;font:12px sans-serif}.label{display:inline-flex;gap:10px;align-items:center;width:320px;height:120px;padding:10px;box-sizing:border-box;border:1px dashed #94a3b8;break-inside:avoid;overflow:hidden}svg{width:96px;height:96px;flex:none}b{display:block;font-size:18px;margin-bottom:4px}p{margin:2px 0}'
  page.head.append(style)
  for (const { code, lines } of labels) {
    const label = page.createElement('div')
    label.className = 'label'
    const words = page.createElement('div')
    // Text nodes, so a name with < or & in it is shown and never run.
    const title = page.createElement('b')
    title.textContent = code
    words.append(title, ...lines.filter(Boolean).map((line) => {
      const text = page.createElement('p')
      text.textContent = line
      return text
    }))
    label.append(drawQr(page, code), words)
    page.body.append(label)
  }
  view.addEventListener('afterprint', () => frame.remove())
  view.focus()
  view.print()
}

function drawQr(page: Document, code: string) {
  const qr = qrcode(0, 'M')
  qr.addData(code)
  qr.make()
  const size = qr.getModuleCount()
  const cells = Array.from({ length: size * size }, (_, i) => [Math.floor(i / size), i % size] as const).filter(([row, column]) => qr.isDark(row, column))
  const svg = page.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `-2 -2 ${size + 4} ${size + 4}`)
  const path = page.createElementNS(SVG, 'path')
  path.setAttribute('d', cells.map(([row, column]) => `M${column},${row}h1v1h-1z`).join(''))
  svg.append(path)
  return svg
}
