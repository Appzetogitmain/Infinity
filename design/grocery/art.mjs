/**
 * Makes the pictures of Grocery in the Customer app: the icons, the cut-outs of the tiles and the pictures of each tab.
 * Usage, from the project folder (needs Node, internet and Google Chrome; set CHROME if it is elsewhere):
 *   node design/grocery/art.mjs apps/customer-app/src/modules/grocery/images
 * With a name after the folder it makes only the pictures whose name starts with it.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { drawAll, tabIcons } from './pictures.mjs'

const [folder, only = ''] = process.argv.slice(2)
if (!folder) throw new Error('Give the folder for the pictures.')

// Downloads are kept, so a second run does not ask for them again.
const kept = join(tmpdir(), 'infinity-grocery-art')
mkdirSync(kept, { recursive: true })
async function download(name, address) {
  const file = join(kept, name)
  if (!existsSync(file)) {
    const answer = await fetch(address)
    if (!answer.ok) throw new Error(`${answer.status} for ${address}`)
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()))
  }
  return readFileSync(file).toString('base64')
}

/** The 3D objects of Fluent Emoji (MIT). */
const objects = [...new Set([...String(drawAll).matchAll(/(?:put\(c, |\[\[|\], \[)'([A-Z][^']+)'/g)].map(([, name]) => name))]
const withSkin = ['Nail polish', 'Santa claus'] // these are kept once for each skin colour
const emoji = (name) => {
  const file = `${name.toLowerCase().replaceAll(' ', '_')}_3d`
  const path = withSkin.includes(name) ? `Default/3D/${file}_default.png` : `3D/${file}.png`
  return download(`${name}.png`, `https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/${encodeURIComponent(name)}/${path}`)
}
/** Fonts of Google Fonts (OFL). They are only used to draw words in pictures. */
const fonts = {
  Caprasimo: 'caprasimo/Caprasimo-Regular.ttf',
  'DM Serif Display': 'dmserifdisplay/DMSerifDisplay-Regular.ttf',
  Milonga: 'milonga/Milonga-Regular.ttf',
  Montserrat: 'montserrat/Montserrat%5Bwght%5D.ttf',
  Sacramento: 'sacramento/Sacramento-Regular.ttf',
  'Playfair Italic': 'playfairdisplay/PlayfairDisplay-Italic%5Bwght%5D.ttf',
}

const [pictures, faces] = await Promise.all([
  Promise.all(objects.map(async (name) => [name, `data:image/png;base64,${await emoji(name)}`])),
  Promise.all(Object.entries(fonts).map(async ([name, path]) => [name, await download(`${name}.ttf`, `https://raw.githubusercontent.com/google/fonts/main/ofl/${path}`)])),
])
const tabs = Object.fromEntries(
  await Promise.all(
    Object.entries(tabIcons).map(async ([name, icon]) => {
      const file = await download(`phosphor-regular-${icon}.svg`, `https://raw.githubusercontent.com/phosphor-icons/core/main/assets/regular/${icon}.svg`)
      return [name, Buffer.from(file, 'base64').toString().replace(/^<svg[^>]*>|<\/svg>$/g, '')]
    })
  )
)
const figtree = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../apps/customer-app/android/app/src/main/res/font/figtree_bold.ttf'))
faces.push(['Figtree', figtree.toString('base64')])

/** Runs in the browser. Returns the pictures as data addresses, by file name. */
async function draw({ pictures, faces, only, tabs }, drawAll) {
  const E = {}
  await Promise.all([
    ...pictures.map(async ([name, source]) => {
      const image = new Image()
      image.src = source
      await image.decode()
      E[name] = image
    }),
    ...faces.map(async ([name, bytes]) => {
      const face = new FontFace(name, `url(data:font/ttf;base64,${bytes})`, { weight: '100 900' })
      document.fonts.add(await face.load())
    }),
  ])
  const out = {}
  const save = async (name, width, height, paint, type = 'webp', quality = 0.88) => {
    if (!name.startsWith(only)) return
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const c = canvas.getContext('2d')
    c.lineCap = c.lineJoin = 'round'
    await paint(c)
    out[`${name}.${type}`] = canvas.toDataURL(`image/${type}`, quality)
  }
  const svg = async (c, inside, size) => {
    const image = new Image()
    image.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${inside}</svg>`)}`
    await image.decode()
    c.drawImage(image, 0, 0)
  }
  await drawAll(E, save, svg, tabs)
  return out
}

const port = 9398
const chrome = spawn(
  process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'grocery-art-'))}`, 'about:blank'],
  { stdio: 'ignore' }
)
try {
  while (!(await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.ok).catch(() => false))) {
    await new Promise((done) => setTimeout(done, 200))
  }
  const page = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json())
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((done) => (socket.onopen = done))
  const answer = new Promise((done) => (socket.onmessage = ({ data }) => done(JSON.parse(data))))
  const expression = `(${draw})(${JSON.stringify({ faces, only, pictures, tabs })}, ${drawAll})`
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  const { result } = await answer
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description)
  mkdirSync(folder, { recursive: true })
  let total = 0
  for (const [file, address] of Object.entries(result.result.value)) {
    const bytes = Buffer.from(address.split(',')[1], 'base64')
    total += bytes.length
    writeFileSync(join(folder, file), bytes)
  }
  console.log(`wrote ${Object.keys(result.result.value).length} pictures, ${Math.round(total / 1024)} KB`)
} finally {
  chrome.kill()
}
process.exit(0)
