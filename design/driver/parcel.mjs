/**
 * Makes the delivery bike from the bike taxi: a parcel box in place of the helmet, "DELIVERY" on the tank.
 * The wheels are the same, so only the complete picture and the body are written.
 * Usage, from the project folder (needs Node and Google Chrome; set CHROME if it is elsewhere):
 *   node design/driver/parcel.mjs apps/driver-app/src/images
 * Run it again after vehicles.py changes the bike.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const folder = process.argv[2]
if (!folder) throw new Error('Give the images folder of the app.')

/** Runs in the browser. All numbers are pixels of the 840 wide bike pictures. */
async function draw(source) {
  const image = new Image()
  image.src = source
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const pen = canvas.getContext('2d')
  pen.drawImage(image, 0, 0)

  // Take "BIKE TAXI" off the tank: each row is filled with the yellow left and right of the words.
  const [left, right, top, bottom] = [410, 530, 208, 306]
  const tank = pen.getImageData(left, top, right - left + 1, bottom - top + 1)
  for (let y = 0; y < tank.height; y++) {
    const row = y * tank.width * 4
    const last = row + (tank.width - 1) * 4
    for (let x = 1; x < tank.width - 1; x++) {
      const share = x / (tank.width - 1)
      for (let c = 0; c < 3; c++) tank.data[row + x * 4 + c] = tank.data[row + c] * (1 - share) + tank.data[last + c] * share
    }
  }
  pen.putImageData(tank, left, top)
  pen.fillStyle = '#141414'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.font = '900 31px "Arial Narrow", Arial, sans-serif'
  pen.fillText('DELIVERY', 466, 256, 150)

  const box = (x, y, w, h, radius, fill) => {
    pen.beginPath()
    pen.roundRect(x, y, w, h, radius)
    pen.fillStyle = fill
    pen.fill()
  }
  const fade = (y0, y1, ...colors) => {
    const gradient = pen.createLinearGradient(0, y0, 0, y1)
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
    return gradient
  }

  // The rack that carries the box, bolted to the tail. It also hides what is left of the helmet.
  pen.strokeStyle = '#1b1b1d'
  pen.lineWidth = 9
  pen.lineCap = 'round'
  pen.beginPath()
  pen.moveTo(78, 196)
  pen.lineTo(96, 228)
  pen.moveTo(196, 196)
  pen.lineTo(178, 224)
  pen.stroke()
  box(44, 186, 196, 18, 6, fade(186, 204, '#3a3a3e', '#141416'))

  // The box: lid, front, a darker side for depth and a reflecting strip.
  box(32, 22, 208, 170, 20, '#1b1b1d')
  box(36, 26, 200, 162, 17, fade(60, 188, '#ffd21f', '#f0a900'))
  box(36, 26, 200, 40, [17, 17, 4, 4], fade(26, 66, '#ffe67a', '#ffc814'))
  pen.save()
  pen.beginPath()
  pen.roundRect(36, 26, 200, 162, 17)
  pen.clip()
  pen.fillStyle = '#00000026'
  pen.fillRect(204, 26, 32, 162)
  pen.fillStyle = '#ffffff55'
  pen.fillRect(44, 32, 6, 150)
  pen.fillStyle = '#1b1b1d'
  pen.fillRect(36, 66, 200, 5)
  pen.fillStyle = fade(160, 172, '#ffffff', '#b9bcc2')
  pen.fillRect(36, 160, 200, 12)
  pen.restore()
  box(118, 58, 36, 22, 5, '#1b1b1d') // latch
  box(128, 64, 16, 8, 3, '#8d9096')

  // A taped parcel, drawn as a small carton, and the word below it.
  pen.strokeStyle = '#141414'
  pen.lineWidth = 4.5
  pen.lineJoin = 'round'
  pen.beginPath()
  for (const points of [
    [[134, 84], [160, 96], [134, 108], [108, 96], [134, 84]],
    [[108, 96], [108, 118], [134, 130], [160, 118], [160, 96]],
    [[134, 108], [134, 130]],
    [[121, 90], [147, 102], [147, 111]],
  ]) {
    points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  }
  pen.stroke()
  pen.fillStyle = '#141414'
  pen.font = '900 34px Arial, sans-serif'
  pen.fillText('PARCEL', 134, 146, 160)

  return canvas.toDataURL('image/webp', 0.9)
}

const port = 9397
const chrome = spawn(
  process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'parcel-'))}`, 'about:blank'],
  { stdio: 'ignore' }
)
while (!(await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.ok).catch(() => false))) {
  await new Promise((done) => setTimeout(done, 200))
}
const page = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json())
const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((done) => (socket.onopen = done))

for (const [from, to] of [
  ['bike.webp', 'parcel.webp'],
  ['bike-body.webp', 'parcel-body.webp'],
]) {
  const source = 'data:image/webp;base64,' + readFileSync(join(folder, from)).toString('base64')
  const answer = new Promise((done) => (socket.onmessage = ({ data }) => done(JSON.parse(data))))
  socket.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression: `(${draw})(${JSON.stringify(source)})`, awaitPromise: true, returnByValue: true },
    })
  )
  const { result } = await answer
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description)
  writeFileSync(join(folder, to), Buffer.from(result.result.value.split(',')[1], 'base64'))
  console.log('wrote', to)
}
chrome.kill()
process.exit(0)
