/**
 * Draws the pictures of the captain's home screen: the delivery rider, bike taxi, auto and cab on the map,
 * all seen from behind, and the icons of the tabs, the map and a delivery request. Icons are one colour, the app tints them.
 * Usage, from the project folder (needs Node and Google Chrome; set CHROME if it is elsewhere):
 *   node design/driver/home.mjs apps/driver-app/src/images
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const folder = process.argv[2]
if (!folder) throw new Error('Give the images folder of the app.')

const INK = '#1b1b1d'

const rider = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 144">
  <ellipse cx="50" cy="132" rx="23" ry="8" fill="#000" opacity=".16"/>
  <rect x="42" y="104" width="16" height="34" rx="8" fill="${INK}"/>
  <path d="M50 112v22" stroke="#4a4a50" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M38 78 29 104v13" fill="none" stroke="#2c2d33" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M62 78 71 104v13" fill="none" stroke="#2c2d33" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M25 119h9M66 119h9" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>
  <path d="M20 50h60" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>
  <ellipse cx="17" cy="45" rx="6" ry="4" fill="${INK}"/>
  <ellipse cx="83" cy="45" rx="6" ry="4" fill="${INK}"/>
  <path d="M33 50 23 53M67 50l10 3" stroke="#e9a800" stroke-width="9" stroke-linecap="round"/>
  <path d="M32 84c-3-27 3-42 18-42s21 15 18 42z" fill="#ffc21a"/>
  <path d="M34 98h32l-4 14H38z" fill="${INK}"/>
  <circle cx="50" cy="27" r="16" fill="#ffc21a"/>
  <path d="M34.5 31c9 6 22 6 31 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
  <path d="M43 14c4-2 10-2 14 0" fill="none" stroke="#ffe488" stroke-width="3" stroke-linecap="round"/>
  <rect x="28" y="58" width="44" height="44" rx="8" fill="${INK}"/>
  <rect x="30.5" y="60.5" width="39" height="39" rx="6" fill="#ffc21a"/>
  <path d="M30.5 70h39" stroke="#e29f00" stroke-width="2"/>
  <g fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round">
    <path d="M50 74 61 80v11l-11 6-11-6V80z"/>
    <path d="m39 80 11 6 11-6M50 86v11"/>
  </g>
  <rect x="43" y="110" width="14" height="5" rx="2.5" fill="#e5383b"/>
</svg>`

// Without the parcel box: the back of the rider, and the seat for the passenger.
const bike = rider
  .replace(/<rect x="28" y="58"[^]*?<\/g>/, `<path d="M50 48v34" stroke="#e29f00" stroke-width="2" stroke-linecap="round"/>
  <path d="M35 66c9 5 21 5 30 0" fill="none" stroke="#fff3c4" stroke-width="4"/>
  <path d="M35 88c0-6 6-9 15-9s15 3 15 9v9c0 3-2 5-5 5H40c-3 0-5-2-5-5z" fill="#3a3b42"/>
  <path d="M39 87c2-3 6-4 11-4s9 1 11 4" fill="none" stroke="#5b5c65" stroke-width="2.5" stroke-linecap="round"/>`)
  .replace('height="5" rx="2.5" fill="#e5383b"/>', 'height="5" rx="2.5" fill="#e5383b"/>\n  <rect x="41" y="117" width="18" height="8" rx="1.5" fill="#ffc21a" stroke="#1b1b1d" stroke-width="1.2"/>')

const shade = (id, from, to) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`

const cab = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <defs>${shade('body', '#ffffff', '#d3d7de')}${shade('glass', '#5d6775', '#232830')}${shade('roof', '#ffffff', '#e8ebef')}</defs>
  <ellipse cx="60" cy="108" rx="50" ry="8" fill="#000" opacity=".18"/>
  <rect x="17" y="84" width="18" height="26" rx="6" fill="${INK}"/><rect x="85" y="84" width="18" height="26" rx="6" fill="${INK}"/>
  <path d="M43 9h34l3 16H40z" fill="#ffc21a" stroke="#d99a00" stroke-width="1.5" stroke-linejoin="round"/>
  <text x="60" y="20.4" font-family="Arial, sans-serif" font-size="9.5" font-weight="700" text-anchor="middle" fill="${INK}">TAXI</text>
  <path d="M38 24h44c5 0 8 2 10 7l9 25H19l9-25c2-5 5-7 10-7z" fill="url(#roof)" stroke="#aab0ba" stroke-width="1.5"/>
  <path d="M40 30h40c3 0 5 1 6 4l7 20H27l7-20c1-3 3-4 6-4z" fill="url(#glass)"/>
  <path d="M42 33h15L46 51H33z" fill="#fff" opacity=".16"/>
  <path d="M13 51h8M99 51h8" stroke="#8d949f" stroke-width="7" stroke-linecap="round"/>
  <path d="M20 54h80c6 0 9 4 9 10v26c0 6-3 9-9 9H20c-6 0-9-3-9-9V64c0-6 3-10 9-10z" fill="url(#body)" stroke="#aab0ba" stroke-width="1.5"/>
  <path d="M24 60h72" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M13 66h19c3 0 4 2 3 5l-2 6c-1 2-2 3-4 3H13zM107 66H88c-3 0-4 2-3 5l2 6c1 2 2 3 4 3h16z" fill="#e5383b"/>
  <path d="M14 70h14M106 70H92" stroke="#ff9a8f" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="43" y="68" width="34" height="13" rx="2" fill="#ffc21a" stroke="${INK}" stroke-width="1.5"/>
  <path d="M48 74.5h24" stroke="${INK}" stroke-width="3" stroke-dasharray="4 2.2"/>
  <path d="M12 88h96v3c0 6-3 9-8 9H20c-5 0-8-3-8-9z" fill="#3a3b42"/>
</svg>`

const auto = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <defs>${shade('top', '#ffd04a', '#f0a900')}${shade('low', '#17a058', '#0b6e39')}${shade('pane', '#5d6775', '#232830')}</defs>
  <ellipse cx="60" cy="110" rx="42" ry="7" fill="#000" opacity=".18"/>
  <rect x="21" y="86" width="15" height="25" rx="6" fill="${INK}"/><rect x="84" y="86" width="15" height="25" rx="6" fill="${INK}"/>
  <path d="M34 10h52c7 0 11 4 12 11l4 45H18l4-45c1-7 5-11 12-11z" fill="url(#top)" stroke="#c98d00" stroke-width="1.5"/>
  <path d="M34 15h52" stroke="#ffeaa6" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M27 24 24 62M93 24l3 38" stroke="#d99a00" stroke-width="2" stroke-linecap="round"/>
  <rect x="38" y="25" width="44" height="25" rx="6" fill="url(#pane)" stroke="#c98d00" stroke-width="2"/>
  <path d="M44 28h13L48 47h-7V31z" fill="#fff" opacity=".16"/>
  <path d="M17 64h86l3 26c1 4-2 7-7 7H21c-5 0-8-3-7-7z" fill="url(#low)" stroke="#075229" stroke-width="1.5"/>
  <path d="M19 68h82" stroke="#5fd096" stroke-width="2" stroke-linecap="round"/>
  <rect x="19" y="74" width="12" height="13" rx="3" fill="#e5383b"/><rect x="89" y="74" width="12" height="13" rx="3" fill="#e5383b"/>
  <path d="M22 78h6M92 78h6" stroke="#ff9a8f" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="42" y="75" width="36" height="13" rx="2" fill="#ffc21a" stroke="${INK}" stroke-width="1.5"/>
  <path d="M48 81.5h24" stroke="${INK}" stroke-width="3" stroke-dasharray="4 2.2"/>
  <path d="M15 95h90" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
</svg>`

const line = (shapes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`

const pin = 'M12 22.5S4.5 15.6 4.5 9.6a7.5 7.5 0 0 1 15 0c0 6-7.5 12.9-7.5 12.9z'

const icons = {
  'home-fill': line('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="#000"/>'),
  clipboard: line(
    '<path d="M8 4H6a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5v-14A1.5 1.5 0 0 0 18 4h-2"/><rect x="8" y="2.5" width="8" height="4" rx="1"/><path d="M9 11.5h6M9 16h6"/>'
  ),
  chart: line('<rect x="3" y="13" width="4.5" height="8" rx="1"/><rect x="9.8" y="3" width="4.5" height="18" rx="1"/><rect x="16.5" y="8" width="4.5" height="13" rx="1"/>'),
  locate: line('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3" fill="#000"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>'),
  bag: line('<path d="M5.5 8h13l1.3 12a1 1 0 0 1-1 1H5.2a1 1 0 0 1-1-1z" fill="#000"/><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3"/>'),
  bell: line('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  'bell-off': line(
    '<path d="M18 8a6 6 0 0 0-9.3-5M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0M3 3l18 18"/>'
  ),
  pin: line(`<path d="${pin}M12 6.6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="#000" fill-rule="evenodd" stroke="none"/>`),
  'pin-line': line(`<path d="${pin}"/><circle cx="12" cy="9.6" r="2.6"/>`),
}

const pictures = [
  { name: 'rider.webp', type: 'image/webp', svg: rider, width: 200, height: 288 },
  { name: 'bike-back.webp', type: 'image/webp', svg: bike, width: 200, height: 288 },
  { name: 'cab-back.webp', type: 'image/webp', svg: cab, width: 288, height: 288 },
  { name: 'auto-back.webp', type: 'image/webp', svg: auto, width: 288, height: 288 },
  ...Object.entries(icons).map(([name, svg]) => ({ name: `${name}.png`, type: 'image/png', svg, width: 96, height: 96 })),
]

/** Runs in the browser. */
async function draw({ svg, type, width, height }) {
  const image = new Image()
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${width}" height="${height}" `))
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').drawImage(image, 0, 0, width, height)
  return canvas.toDataURL(type, 0.92)
}

const port = 9398
const chrome = spawn(
  process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'home-art-'))}`, 'about:blank'],
  { stdio: 'ignore' }
)
while (!(await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.ok).catch(() => false))) {
  await new Promise((done) => setTimeout(done, 200))
}
const page = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json())
const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((done) => (socket.onopen = done))

for (const picture of pictures) {
  const answer = new Promise((done) => (socket.onmessage = ({ data }) => done(JSON.parse(data))))
  socket.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: { expression: `(${draw})(${JSON.stringify(picture)})`, awaitPromise: true, returnByValue: true },
    })
  )
  const { result } = await answer
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception.description)
  writeFileSync(join(folder, picture.name), Buffer.from(result.result.value.split(',')[1], 'base64'))
  console.log('wrote', picture.name)
}
chrome.kill()
process.exit(0)
