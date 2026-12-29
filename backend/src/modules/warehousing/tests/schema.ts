import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** What prisma/schema says about each table, for memory-db.ts. */

export type Relation = { table: string; from: string; to: string; many: boolean }
type Default = () => unknown

const folder = fileURLToPath(new URL('../../../../prisma/schema/', import.meta.url))
const text = readdirSync(folder).filter((name) => name.endsWith('.prisma')).map((name) => readFileSync(folder + name, 'utf8')).join('\n')
const bodies = [...text.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)].map(([, model = '', body = '']) => [model, body] as const)
const models = new Set(bodies.map(([model]) => model))
/** "PetPack" → "petPack", as in the client. */
const tableOf = (model: string) => model.charAt(0).toLowerCase() + model.slice(1)
const list = (words: string) => words.split(',').map((word) => word.trim().replace(/\(.*/, ''))

export const relations: Record<string, Record<string, Relation>> = {}
export const uniques: Record<string, string[][]> = {}
const defaults: Record<string, Record<string, Default>> = {}

/** `@default(…)` of a column, or null for a column that may be empty. */
function defaultOf(type: string, rest: string): Default | undefined {
  const given = /@default\((.*?)\)(?:\s|$)/.exec(`${rest} `)?.[1]
  if (/@updatedAt/.test(rest) || given === 'now()') return () => new Date()
  if (given?.startsWith('uuid')) return () => randomUUID()
  if (type.endsWith('[]')) return () => []
  if (given === undefined) return type.endsWith('?') ? () => null : undefined
  if (given.startsWith('"')) return () => JSON.parse(given) as string
  if (given === 'true' || given === 'false') return () => given === 'true'
  return Number.isNaN(Number(given)) ? () => given : () => Number(given)
}

type Field = { table: string; name: string; type: string; rest: string; other: string }
const links: Field[] = []
for (const [model, body] of bodies) {
  const table = tableOf(model)
  relations[table] = {}
  uniques[table] = []
  defaults[table] = {}
  for (const line of body.split('\n').map((one) => one.trim())) {
    const key = /^@@(?:unique|id)\(\[(.*?)\]/.exec(line)
    if (key) uniques[table].push(list(key[1]!))
    const [, name = '', type = '', rest = ''] = /^(\w+)\s+(\w+(?:\[\]|\?)?)\s*(.*)$/.exec(line) ?? []
    if (!name || line.startsWith('//') || line.startsWith('@@')) continue
    const other = type.replace(/[[\]?]/g, '')
    if (models.has(other)) {
      links.push({ table, name, type, rest, other: tableOf(other) })
      continue
    }
    if (/@id\b|@unique\b/.test(rest)) uniques[table].push([name])
    const value = defaultOf(type, rest)
    if (value) defaults[table][name] = value
  }
}
// First the side that holds the key, then the other side, which finds its partner by the table or the name of the relation.
const keys = links.flatMap((link) => {
  const [, from = '', to = ''] = /fields: \[(\w+)\], references: \[(\w+)\]/.exec(link.rest) ?? []
  return from ? [{ ...link, from, to }] : []
})
const nameOf = (rest: string) => /@relation\((?:name: )?"(\w+)"/.exec(rest)?.[1]
for (const { table, name, other, from, to } of keys) relations[table]![name] = { table: other, from, to, many: false }
for (const { table, name, type, rest, other } of links) {
  if (relations[table]![name]) continue
  const key = keys.find((one) => one.table === other && one.other === table && nameOf(one.rest) === nameOf(rest))
  if (key) relations[table]![name] = { table: other, from: key.to, to: key.from, many: type.endsWith('[]') }
}

export const defaultsOf = (table: string) => Object.fromEntries(Object.entries(defaults[table] ?? {}).map(([name, value]) => [name, value()]))
