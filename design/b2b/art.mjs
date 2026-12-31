// Renders the pictures of the B2B categories and sample products in headless Chrome. See README.md.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [three, out, only = '', list = 'scenes'] = process.argv.slice(2)
if (!three || !out || !existsSync(join(three, 'build/three.module.js'))) {
  console.error('Use: node design/b2b/art.mjs <folder of three> <folder for the pictures> [start of a name] [scenes or products]')
  process.exit(1)
}
const here = dirname(fileURLToPath(import.meta.url))
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const profile = mkdtempSync(join(tmpdir(), 'b2b-art-'))
mkdirSync(out, { recursive: true })

const page = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script>const say = (m) => fetch('/fail', { method: 'POST', body: String(m) }); onerror = (m, f, l) => say(m + ' ' + f + ':' + l); onunhandledrejection = (e) => say(e.reason?.stack ?? e.reason)</script>
<script type="module" src="/${list === 'products' ? 'products' : 'scenes'}.js"></script>`

let browser
const finish = (code) => {
  browser?.kill()
  server.close()
  setTimeout(() => {
    try { rmSync(profile, { recursive: true, force: true }) } catch { /* Chrome still holds it; the system clears its temporary folder */ }
    process.exit(code)
  }, 800)
}
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname
  if (request.method === 'POST') {
    const parts = []
    for await (const part of request) parts.push(part)
    const body = Buffer.concat(parts)
    response.end()
    if (path === '/fail') { console.error(body.toString()); finish(1) }
    else if (path === '/done') finish(0)
    else { writeFileSync(join(out, path.slice(1).replace(/[^a-z-]/g, '') + '.webp'), body); console.log(path.slice(1), body.length) }
    return
  }
  if (path === '/') { response.setHeader('Content-Type', 'text/html'); response.end(page); return }
  const file = /^\/(scenes|products|kit)\.js$/.test(path) ? join(here, path.slice(1)) : resolve(three, '.' + path.replace('/three', ''))
  if (!existsSync(file)) { response.statusCode = 404; response.end(); return }
  response.setHeader('Content-Type', 'text/javascript')
  createReadStream(file).pipe(response)
}).listen(0, '127.0.0.1', () => {
  browser = spawn(chrome, ['--headless=new', '--enable-unsafe-swiftshader', '--no-first-run', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/?only=${only}`], { stdio: 'ignore' })
})
setTimeout(() => { console.error('Chrome did not finish in time.'); finish(1) }, 100_000).unref()
