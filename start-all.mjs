// Runs the whole project in one terminal. Start it with .\start-all.bat and stop it with Ctrl+C.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const parts = [
  { name: 'backend ', folder: 'backend', script: 'dev', colour: 33 },
  // The web panels started here use the backend on this PC, not the live server.
  { name: 'panels  ', folder: 'frontend', script: 'dev', colour: 36, env: { API_TARGET: 'http://localhost:5000' } },
  { name: 'customer', folder: 'apps/customer-app', script: 'web', colour: 32 },
  { name: 'vendor  ', folder: 'apps/vendor-app', script: 'web', colour: 35 },
  { name: 'captain ', folder: 'apps/driver-app', script: 'web', colour: 34 },
]

console.log(`
Web panels    http://localhost:5173/admin
Customer web  http://localhost:5174
Vendor web    http://localhost:5175
Captain web   http://localhost:5176
Backend       http://localhost:5000
`)

for (const { name, folder, script, colour, env } of parts) {
  const label = `\x1b[${colour}m${name} |\x1b[0m `
  const child = spawn(`npm run ${script}`, {
    cwd: fileURLToPath(new URL(folder, import.meta.url)),
    env: { ...process.env, FORCE_COLOR: '1', ...env },
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  for (const stream of [child.stdout, child.stderr]) {
    let rest = ''
    stream.setEncoding('utf8').on('data', (chunk) => {
      const lines = (rest + chunk).split('\n')
      rest = lines.pop()
      for (const line of lines) process.stdout.write(`${label}${line.trimEnd()}\n`)
    })
  }
  child.on('exit', (code) => console.log(`${label}stopped (code ${code})`))
}
