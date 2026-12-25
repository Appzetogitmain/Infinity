/**
 * Keeps the photos of the development database the same on this PC and in the team's folder on our server.
 *
 *   npm run files:sync              once
 *   npm run files:sync -- --watch   again every 30 seconds, until Ctrl+C
 *
 * Copies what one side lacks, in both directions. It never deletes or replaces a file, and never touches the
 * live site's files. Only public photos are copied, not documents.
 * Needs FILES_SYNC_LOGIN in backend/.env. The server is the one of DB_TUNNEL.
 */
import 'dotenv/config'
import { createHash } from 'node:crypto'
import { mkdir, readdir, rename } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import ssh2 from 'ssh2'
import { FILE_PREFIX } from '../../shared/contracts/files.ts'
import { placeOf, storageRoot } from '../src/core/media/files.ts'

const REMOTE = 'infinity-dev-files/public' // in the home folder of the login
const LOCAL = path.join(storageRoot, 'public')
const AT_ONCE = 8

const { DB_TUNNEL, DB_TUNNEL_HOST_KEY, FILES_SYNC_LOGIN = '' } = process.env
const [username, ...rest] = FILES_SYNC_LOGIN.split(':')
const password = rest.join(':')
if (!DB_TUNNEL || !DB_TUNNEL_HOST_KEY || !username || !password) {
  console.error('Set FILES_SYNC_LOGIN=<user>:<password> in backend/.env, next to the DB_TUNNEL lines.')
  process.exit(1)
}

/** Only names the API would serve. Unfinished copies start with a dot, so they are skipped too. */
const isPhoto = (name) => placeOf(FILE_PREFIX + name) !== undefined

/** Written under this name first, so nobody gets half a photo. */
const unfinished = (place) => path.posix.join(path.posix.dirname(place), `.${process.pid}-${path.posix.basename(place)}`)

async function onThisPc() {
  await mkdir(LOCAL, { recursive: true })
  const entries = await readdir(LOCAL, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(LOCAL, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter(isPhoto)
}

function connect() {
  const server = new URL(DB_TUNNEL)
  const client = new ssh2.Client()
  return new Promise((resolve, reject) => {
    client
      .on('ready', () => resolve(client))
      .on('error', reject)
      .connect({
        host: server.hostname,
        port: Number(server.port || 22),
        username,
        password,
        // Only our own server is accepted.
        algorithms: { serverHostKey: ['ssh-ed25519'] },
        hostVerifier: (key) =>
          createHash('sha256').update(key).digest('base64').replace(/=+$/, '') ===
          DB_TUNNEL_HOST_KEY.replace(/^SHA256:/, ''),
        readyTimeout: 15_000,
      })
  })
}

async function sync() {
  const client = await connect()
  try {
    const sftp = await promisify(client.sftp.bind(client))()
    const call = (name, ...args) => promisify(sftp[name].bind(sftp))(...args)

    const makeFolder = async (folder) => {
      const parts = folder.split('/')
      for (let depth = 1; depth <= parts.length; depth++) {
        // Fails when the folder is already there. A real problem shows when a file is written.
        await call('mkdir', parts.slice(0, depth).join('/')).catch(() => {})
      }
    }
    const onServer = async (folder = '') => {
      const entries = await call('readdir', `${REMOTE}/${folder}`)
      const names = await Promise.all(
        entries.map(({ filename, attrs }) => {
          const name = folder + filename
          if (!isPhoto(name)) return []
          return attrs.isDirectory() ? onServer(`${name}/`) : attrs.isFile() ? [name] : []
        })
      )
      return names.flat()
    }
    const send = async (name) => {
      const place = `${REMOTE}/${name}`
      await call('fastPut', placeOf(FILE_PREFIX + name), unfinished(place))
      await call('rename', unfinished(place), place)
    }
    const receive = async (name) => {
      const place = placeOf(FILE_PREFIX + name)
      const part = path.join(path.dirname(place), `.${process.pid}-${path.basename(place)}`)
      await mkdir(path.dirname(place), { recursive: true })
      await call('fastGet', `${REMOTE}/${name}`, part)
      await rename(part, place)
    }
    const inGroups = async (names, copy) => {
      for (let i = 0; i < names.length; i += AT_ONCE) await Promise.all(names.slice(i, i + AT_ONCE).map(copy))
    }

    await makeFolder(REMOTE)
    const [here, there] = await Promise.all([onThisPc(), onServer()])
    // ponytail: compares names only. Uploads are named after their bytes, so the same name is the same photo.
    const toSend = here.filter((name) => !there.includes(name))
    const toReceive = there.filter((name) => !here.includes(name))
    for (const folder of new Set(toSend.map((name) => path.posix.dirname(name)))) await makeFolder(`${REMOTE}/${folder}`)
    await inGroups(toSend, send)
    await inGroups(toReceive, receive)
    return { sent: toSend.length, received: toReceive.length, total: here.length + toReceive.length }
  } finally {
    client.end()
  }
}

const watch = process.argv.includes('--watch')
do {
  try {
    const { sent, received, total } = await sync()
    if (!watch || sent || received) console.log(`${sent} photos sent, ${received} received, ${total} on both sides`)
  } catch (error) {
    console.error(`Could not sync the photos: ${error.message}`)
    process.exitCode = 1
  }
  if (watch) await sleep(30_000)
} while (watch)
process.exit()
