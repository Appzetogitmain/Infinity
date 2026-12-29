/**
 * Runs a command with the database ready: node scripts/with-db.mjs <package> [arguments]
 *
 * With DB_TUNNEL in .env it first opens an SSH tunnel to the team's development database.
 * Without it, the command simply runs. See docs/DEV_DATABASE.md.
 */
import 'dotenv/config'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

const [name, ...args] = process.argv.slice(2)
const env = { ...process.env }

if (env.DB_TUNNEL) {
  try {
    env.DATABASE_URL = await openTunnel(env)
  } catch (error) {
    console.error(`Could not connect to the development database: ${error.message}`)
    console.error('Check your internet and the DB_TUNNEL lines in backend/.env.')
    process.exit(1)
  }
}

// Started through Node instead of npm's shortcuts, so it also works on Windows.
const folder = new URL(`../node_modules/${name}/`, import.meta.url)
const { bin } = JSON.parse(readFileSync(new URL('package.json', folder), 'utf8'))
const file = new URL(typeof bin === 'string' ? bin : bin[name], folder)
const child = spawn(process.execPath, [fileURLToPath(file), ...args], { stdio: 'inherit', env })

// Ctrl+C reaches the command directly. Stay open until it has finished.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => child.kill('SIGTERM'))
child.on('exit', (code) => process.exit(code ?? 1))

/** Opens the tunnel on a free local port and returns the DATABASE_URL to use. */
async function openTunnel({ DB_TUNNEL, DB_TUNNEL_KEY, DB_TUNNEL_HOST_KEY, DATABASE_URL }) {
  if (!DB_TUNNEL_KEY || !DB_TUNNEL_HOST_KEY || !DATABASE_URL) {
    throw new Error('DB_TUNNEL_KEY, DB_TUNNEL_HOST_KEY or DATABASE_URL is missing')
  }
  const { default: ssh2 } = await import('ssh2')
  const server = new URL(DB_TUNNEL)
  const target = new URL(DATABASE_URL)
  const targetHost = target.hostname
  const targetPort = Number(target.port || 5432)

  // The database connections take turns on a few SSH connections. On a single one small answers wait for
  // each other: five questions at once then took about 105 ms each instead of 38.
  const LINES = 3
  /** @type {(Promise<import('ssh2').Client> | undefined)[]} */
  const lines = []
  let turn = 0
  const connect = (line = turn++ % LINES) =>
    (lines[line] ??= new Promise((resolve, reject) => {
      const client = new ssh2.Client()
      const forget = () => (lines[line] = undefined)
      client
        .on('ready', () => {
          // Sends small packets at once. Without this every query waits for the answer to the packet before it.
          client.setNoDelay(true)
          resolve(client)
        })
        .on('error', (error) => {
          forget()
          reject(error)
        })
        .on('close', () => {
          forget()
          reject(new Error('connection closed'))
        })
        .connect({
          host: server.hostname,
          port: Number(server.port || 22),
          username: server.username,
          privateKey: Buffer.from(DB_TUNNEL_KEY, 'base64'),
          // Only our own server is accepted.
          algorithms: { serverHostKey: ['ssh-ed25519'] },
          hostVerifier: (key) =>
            createHash('sha256').update(key).digest('base64').replace(/=+$/, '') ===
            DB_TUNNEL_HOST_KEY.replace(/^SHA256:/, ''),
          // A dead line is given up after about 15 seconds. The next question opens a new one.
          keepaliveInterval: 5_000,
          readyTimeout: 15_000,
        })
    }))

  await connect()

  // Every database connection reuses an SSH connection, or opens a new one if it dropped.
  const local = createServer({ noDelay: true }, (socket) => {
    socket.on('error', () => socket.destroy())
    connect().then(
      (client) =>
        client.forwardOut('127.0.0.1', 0, targetHost, targetPort, (error, stream) => {
          if (error) return void socket.destroy()
          stream.on('error', () => socket.destroy()).on('close', () => socket.destroy())
          socket.on('close', () => stream.destroy())
          socket.pipe(stream).pipe(socket)
        }),
      () => socket.destroy()
    )
  })
  await new Promise((resolve, reject) => {
    local.once('error', reject).listen(0, '127.0.0.1', resolve)
  })

  target.hostname = '127.0.0.1'
  target.port = String(local.address().port)
  console.log('Connected to the development database.')
  return target.href
}
