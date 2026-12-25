/**
 * Makes the splash of the Vendor app: the infinity road lights up (animated WebP), the last frame as a
 * still picture, the wordmark in white and the sound.
 * Usage, from the project folder (needs Node and Google Chrome; set CHROME if it is elsewhere):
 *   node design/vendor/splash.mjs apps/vendor-app/src/assets apps/vendor-app/android/app/src/main/res/raw/splash.wav
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [folder, soundFile] = process.argv.slice(2)
if (!soundFile) throw new Error('Give the assets folder of the app and the path of the sound.')
const logos = join(dirname(fileURLToPath(import.meta.url)), '../logo')
const data = (file) => 'data:image/png;base64,' + readFileSync(join(logos, file)).toString('base64')

const WIDTH = 640
const HEIGHT = 400
const FRAMES = 52
const MS = 33 // of one frame
/** The background of the screen (src/Splash.tsx) and of the native launch screen. */
const NIGHT = '#000000' // black, which lossy WebP gives back unchanged, so no edge shows

/** Runs in the browser. Returns the frames, the still picture and the wordmark as data addresses. */
async function draw(symbolSource, logoSource, { WIDTH, HEIGHT, FRAMES, NIGHT }) {
  const load = async (source) => {
    const image = new Image()
    image.src = source
    await image.decode()
    return image
  }
  const make = (width, height) => Object.assign(document.createElement('canvas'), { width, height })
  const [symbol, logo] = await Promise.all([load(symbolSource), load(logoSource)])

  // The symbol, cut out of its picture and placed in the middle, a little brighter for the dark background.
  const from = { x: 37, y: 270, width: 951, height: 482 }
  const to = { width: 540, height: (540 * from.height) / from.width }
  to.x = (WIDTH - to.width) / 2
  to.y = (HEIGHT - to.height) / 2
  const full = make(WIDTH, HEIGHT)
  const bright = full.getContext('2d')
  bright.drawImage(symbol, from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height)
  bright.globalCompositeOperation = 'source-atop'
  bright.fillStyle = 'rgba(190, 235, 255, 0.14)'
  bright.fillRect(0, 0, WIDTH, HEIGHT)

  // Middle of the road, in driving order, as design/driver/splash.py reads it from the same symbol.
  const points = [[541,470],[470,425],[385,402],[300,425],[248,480],[233,550],[255,615],[305,663],[365,679],[430,662],[490,612],[560,540],
    [640,455],[715,385],[790,345],[870,333],[950,358],[1003,415],[1018,485],[1000,560],[940,630],[840,672],[740,650],[626,571]]
    .map(([x, y]) => [to.x + ((x - 170) / 915) * to.width, to.y + ((y - 267) / 471) * to.height])
  const road = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
    for (let s = 0; s < 20; s++) {
      const t = s / 20
      road.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)))
    }
  }

  const clamp = (x) => Math.max(0, Math.min(1, x))
  const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))

  const frames = []
  let still
  for (let i = 0; i < FRAMES; i++) {
    const at = clamp((i - 3) / 36)
    const drive = at * 0.3 + smooth(at) * 0.7 // how much of the road is lit
    const done = smooth((i - 36) / 10)
    const canvas = make(WIDTH, HEIGHT)
    const pen = canvas.getContext('2d')
    pen.fillStyle = NIGHT
    pen.fillRect(0, 0, WIDTH, HEIGHT)

    pen.globalAlpha = 0.14 * smooth(i / 8) // the way ahead, faintly
    pen.drawImage(full, 0, 0)
    pen.globalAlpha = 1

    const lit = make(WIDTH, HEIGHT)
    const light = lit.getContext('2d')
    const end = Math.round(drive * (road.length - 1))
    if (end > 0) {
      light.lineWidth = 96
      light.lineCap = 'round'
      light.lineJoin = 'round'
      light.beginPath()
      road.slice(0, end + 1).forEach(([x, y], k) => (k ? light.lineTo(x, y) : light.moveTo(x, y)))
      light.stroke()
      light.globalCompositeOperation = 'source-in'
      light.drawImage(full, 0, 0)
      light.globalCompositeOperation = 'source-over'
      light.globalAlpha = done // whatever the stroke missed comes in at the end
      light.drawImage(full, 0, 0)
    }
    pen.filter = 'blur(24px)'
    pen.globalAlpha = 0.55 + 0.35 * Math.exp(-(((i - 40) / 4) ** 2))
    pen.drawImage(lit, 0, 0)
    pen.filter = 'none'
    pen.globalAlpha = 1
    pen.drawImage(lit, 0, 0)

    frames.push(canvas.toDataURL('image/webp', 0.86))
    if (i === FRAMES - 1) still = canvas.toDataURL('image/png')
  }

  // The wordmark of the logo, turned white for the dark background.
  const box = { x: 178, y: 772, width: 915, height: 274 }
  const name = make(box.width, box.height)
  const ink = name.getContext('2d')
  ink.drawImage(logo, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height)
  const pixels = ink.getImageData(0, 0, box.width, box.height)
  for (let p = 0; p < pixels.data.length; p += 4) {
    const dark = 245 - Math.min(pixels.data[p], pixels.data[p + 1], pixels.data[p + 2])
    pixels.data.set([255, 255, 255, Math.round(clamp(dark / 210) * 255)], p)
  }
  ink.putImageData(pixels, 0, 0)
  const small = make(610, Math.round((610 * box.height) / box.width))
  small.getContext('2d').drawImage(name, 0, 0, small.width, small.height)

  return { frames, still, name: small.toDataURL('image/png') }
}

/** Joins single WebP pictures without transparency into one that plays once. */
function animate(frames) {
  const number = (value, bytes) => Buffer.from(Array.from({ length: bytes }, (_, i) => (value >> (8 * i)) & 255))
  const chunk = (name, body) => Buffer.concat([Buffer.from(name), number(body.length, 4), body, Buffer.alloc(body.length & 1)])
  const size = Buffer.concat([number(WIDTH - 1, 3), number(HEIGHT - 1, 3)])
  const parts = frames.map((file) => {
    const keep = []
    for (let at = 12; at < file.length; ) {
      const length = file.readUInt32LE(at + 4)
      const next = at + 8 + length + (length & 1)
      if (['VP8 ', 'VP8L'].includes(file.toString('ascii', at, at + 4))) keep.push(file.subarray(at, next))
      at = next
    }
    // At the top left, the whole size, for MS milliseconds; each frame replaces the one before.
    return chunk('ANMF', Buffer.concat([number(0, 3), number(0, 3), size, number(MS, 3), number(2, 1), ...keep]))
  })
  const body = Buffer.concat([
    Buffer.from('WEBP'),
    chunk('VP8X', Buffer.concat([number(0x02, 1), number(0, 3), size])), // an animation
    chunk('ANIM', Buffer.concat([number(0, 4), number(1, 2)])),
    ...parts,
  ])
  return Buffer.concat([Buffer.from('RIFF'), number(body.length, 4), body])
}

/** A rising shimmer while the road lights up, two bells when it is lit, and a soft note for each line after. */
function sound() {
  const RATE = 44100
  const out = new Float64Array(Math.round(3.2 * RATE))
  const tone = (start, note, level, decay, partials = [[1, 1], [2, 0.3], [3.01, 0.1]]) => {
    for (let i = Math.round(start * RATE); i < out.length; i++) {
      const t = i / RATE - start
      const rise = Math.min(t / 0.006, 1)
      for (const [multiple, share] of partials) out[i] += level * share * rise * Math.sin(2 * Math.PI * note * multiple * t) * Math.exp(-t * decay * multiple)
    }
  }
  ;[392, 493.88, 587.33, 783.99, 987.77].forEach((note, i) => tone(0.12 + i * 0.22, note, 0.07 + i * 0.012, 3.5, [[1, 1], [2, 0.15]]))
  tone(1.33, 659.26, 0.2, 2.6)
  tone(1.46, 987.77, 0.17, 2.6)
  ;[783.99, 987.77, 1318.51].forEach((note, i) => tone(1.62 + i * 0.22, note, 0.12, 7))
  const most = out.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
  const samples = Buffer.alloc(out.length * 2)
  out.forEach((value, i) => samples.writeInt16LE(Math.round((value / most) * 0.5 * Math.min(1, (3.2 - i / RATE) / 0.5) * 32767), i * 2))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + samples.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(samples.length, 40)
  return Buffer.concat([head, samples])
}

const port = 9399
const chrome = spawn(
  process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'splash-'))}`, 'about:blank'],
  { stdio: 'ignore' }
)
while (!(await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.ok).catch(() => false))) {
  await new Promise((done) => setTimeout(done, 200))
}
const page = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json())
const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((done) => (socket.onopen = done))
let asked = 0
async function run(expression) {
  const answer = new Promise((done) => (socket.onmessage = ({ data: message }) => done(JSON.parse(message))))
  socket.send(JSON.stringify({ id: ++asked, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  const { result } = await answer
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description)
  return result.result.value
}
const expression = `(${draw})(${JSON.stringify(data('symbol-transparent.png'))}, ${JSON.stringify(data('infinity-logo.png'))}, ${JSON.stringify({ WIDTH, HEIGHT, FRAMES, NIGHT })})`
const made = await run(expression)
const bytes = (address) => Buffer.from(address.split(',')[1], 'base64')
writeFileSync(join(folder, 'splash.webp'), animate(made.frames.map(bytes)))
writeFileSync(join(folder, 'splash-still.png'), bytes(made.still))
writeFileSync(join(folder, 'splash-name.png'), bytes(made.name))
writeFileSync(soundFile, sound())
console.log('wrote splash.webp, splash-still.png, splash-name.png and the sound')
chrome.kill()
process.exit(0)
