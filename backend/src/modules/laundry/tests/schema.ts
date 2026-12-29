import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** What prisma/schema says about each table, for memory-db.ts. A new table or column needs nothing here. */

export type Column = {
  name: string
  sqlName: string
  type: string
  isList: boolean
  isOptional: boolean
  isUpdatedAt: boolean
  /** Only the date is kept: `@db.Date`. */
  isDay: boolean
  isUuid: boolean
  makeDefault?: () => unknown
}
export type Relation = {
  name: string
  table: string
  isList: boolean
  /** The columns that belong together: ours and theirs. */
  on: [ours: string, theirs: string][]
  /** This table has the foreign key. */
  ownsKey: boolean
  onDelete: string
}
export type Table = { name: string; sqlName: string; columns: Map<string, Column>; relations: Map<string, Relation>; uniques: string[][] }

const folder = path.resolve(import.meta.dirname, '../../../../prisma/schema')
const source = readdirSync(folder).filter((file) => file.endsWith('.prisma')).map((file) => readFileSync(path.join(folder, file), 'utf8')).join('\n')
const blocks = [...source.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map((found) => ({ name: found[1]!, body: found[2]! }))
const names = new Set(blocks.map(({ name }) => name))
const inBrackets = (text: string | undefined) => (text ?? '').split(',').map((one) => one.trim()).filter(Boolean)

let clock = 0
/** Each moment is a little later than the one before, so "the newest first" is certain. */
export const tick = () => new Date((clock = Math.max(clock + 1, Date.now())))

function defaultOf(type: string, written: string): () => unknown {
  if (written.startsWith('uuid(')) return randomUUID
  if (written === 'now()') return tick
  if (written === 'autoincrement()') {
    let last = 0
    return () => ++last
  }
  const value: unknown = JSON.parse(written)
  return type === 'Json' ? () => JSON.parse(String(value)) as unknown : () => structuredClone(value)
}

type Unresolved = Relation & { relation: string | undefined }
const unresolved = new Map<string, Map<string, Unresolved>>()

export const tables = new Map(
  blocks.map(({ name, body }): [string, Table] => {
    const table: Table = { name, sqlName: /@@map\("(\w+)"\)/.exec(body)?.[1] ?? name, columns: new Map(), relations: new Map(), uniques: [] }
    const relations = new Map<string, Unresolved>()
    for (const line of body.split('\n').map((one) => one.trim()).filter((one) => one && !one.startsWith('//'))) {
      if (line.startsWith('@@')) {
        const together = /^@@(?:unique|id)\(\[([^\]]*)\]/.exec(line)
        if (together) table.uniques.push(inBrackets(together[1]))
        continue
      }
      const found = /^(\w+)\s+(\w+)(\[\]|\?)?\s*(.*)$/.exec(line)
      if (!found) throw new Error(`Cannot read this line of ${name}: ${line}`)
      const [, field, type, kind, rest] = found as unknown as [string, string, string, string | undefined, string]
      if (names.has(type)) {
        const written = /@relation\((.*?)\)(?:\s|$)/.exec(rest)?.[1] ?? ''
        const ours = inBrackets(/fields:\s*\[([^\]]*)\]/.exec(written)?.[1])
        const theirs = inBrackets(/references:\s*\[([^\]]*)\]/.exec(written)?.[1])
        relations.set(field, {
          name: field, table: type, isList: kind === '[]', on: ours.map((one, i) => [one, theirs[i]!]), ownsKey: ours.length > 0, onDelete: /onDelete:\s*(\w+)/.exec(written)?.[1] ?? (ours.length ? 'Restrict' : ''), relation: /"(\w+)"/.exec(written)?.[1],
        })
        continue
      }
      const written = /@default\(((?:[^()]|\([^()]*\))*)\)/.exec(rest)?.[1]
      table.columns.set(field, {
        name: field, sqlName: /@map\("(\w+)"\)/.exec(rest)?.[1] ?? field, type, isList: kind === '[]', isOptional: kind === '?', isUpdatedAt: rest.includes('@updatedAt'), isDay: rest.includes('@db.Date'), isUuid: rest.includes('@db.Uuid'),
        ...(written === undefined ? {} : { makeDefault: defaultOf(type, written) }),
      })
      if (/@(id|unique)\b/.test(rest)) table.uniques.push([field])
    }
    unresolved.set(name, relations)
    return [name, table]
  })
)

// The side without the key is described by the other one.
for (const [name, relations] of unresolved) {
  for (const [field, { relation, ...one }] of relations) {
    if (!one.ownsKey) {
      const other = [...unresolved.get(one.table)!.values()].find((it) => it.ownsKey && it.table === name && it.relation === relation)
      if (!other) throw new Error(`${name}.${field} has no other side`)
      one.on = other.on.map(([ours, theirs]) => [theirs, ours])
    }
    tables.get(name)!.relations.set(field, one)
  }
}
