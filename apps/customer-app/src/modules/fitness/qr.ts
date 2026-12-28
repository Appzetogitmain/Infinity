import qrcode from 'qrcode-generator'

/** The squares of a QR code, row by row. Squares of the same colour that touch are one piece, so there is less to draw. */
export function qrRows(text: string) {
  const code = qrcode(0, 'M') // 0: as small as the text allows
  code.addData(text, /^\d+$/.test(text) ? 'Numeric' : 'Byte')
  code.make()
  const size = code.getModuleCount()
  return Array.from({ length: size }, (_, y) => {
    const row: { dark: boolean; length: number }[] = []
    for (let x = 0; x < size; x++) {
      const dark = code.isDark(y, x)
      const last = row.at(-1)
      if (last?.dark === dark) last.length++
      else row.push({ dark, length: 1 })
    }
    return row
  })
}
