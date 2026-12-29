import { AsyncLocalStorage } from 'node:async_hooks'
import { tables, tick, type Column, type Relation, type Table } from './schema'

/**
 * Stands in for PostgreSQL, so the real routes run in the unit tests. It is strict where a mistake would hide: it checks the
 * type of every column, required ones, unique ones and foreign keys, refuses names it does not know, and refuses `db` inside a
 * transaction, which would read past the locks. Transactions run one after another. What two connections do to each other at
 * the same moment only the real database shows: GitHub runs the same scenarios there.
 */

type Row = Record<string, unknown>
type Shape = Record<string, unknown>
type Order = Record<string, unknown>
type Args = { where?: Row; data?: Row | Row[]; create?: Row; update?: Row; include?: Shape; select?: Shape; orderBy?: Order | Order[]; take?: number; skip?: number; skipDuplicates?: boolean; by?: string[]; _sum?: Shape; _count?: unknown }

const isPlain = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)
const listOf = <T>(value: T | T[]) => (Array.isArray(value) ? value : [value])
const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b)
const compare = (a: unknown, b: unknown) => (same(a, b) ? 0 : (a as number) < (b as number) ? -1 : 1)
const fault = (code: string, message: string) => Object.assign(new Error(message), { code })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The value as PostgreSQL would keep it, or an error where it would refuse. */
function keep({ name, type, isList, isOptional, isDay, isUuid }: Column, value: unknown, table: string): unknown {
  const wrong = (why: string) => new Error(`${table}.${name} ${why}, but got ${JSON.stringify(value, (_key, one: unknown) => (typeof one === 'bigint' ? String(one) : one))}`)
  const one = (given: unknown): unknown => {
    if (type === 'String') {
      if (typeof given !== 'string') throw wrong('is text')
      if (isUuid && !UUID.test(given)) throw wrong('is a uuid')
      return given
    }
    if (type === 'Int') {
      if (!Number.isInteger(given) || Math.abs(given as number) > 2_147_483_647) throw wrong('is a whole number')
      return given
    }
    if (type === 'BigInt') return BigInt(given as number)
    if (type === 'Float') {
      if (typeof given !== 'number' || !Number.isFinite(given)) throw wrong('is a number')
      return given
    }
    if (type === 'Boolean') {
      if (typeof given !== 'boolean') throw wrong('is true or false')
      return given
    }
    if (type === 'DateTime') {
      const at = given instanceof Date ? given : new Date(String(given))
      if (Number.isNaN(at.getTime())) throw wrong('is a moment')
      return isDay ? new Date(`${at.toISOString().slice(0, 10)}T00:00:00Z`) : new Date(at)
    }
    return JSON.parse(JSON.stringify(given)) as unknown
  }
  if (value === null) {
    if (!isOptional) throw wrong('is required')
    return null
  }
  if (!isList) return one(value)
  if (!Array.isArray(value)) throw wrong('is a list')
  return value.map(one)
}

export function memoryDb() {
  const rows = new Map<string, Row[]>([...tables.keys()].map((name) => [name, []]))
  const rowsOf = ({ name }: Table) => rows.get(name)!
  const tableOf = (name: string) => tables.get(name)!
  const relatedTo = (row: Row, { table, on }: Relation) => (on.some(([ours]) => row[ours] === null || row[ours] === undefined) ? [] : rowsOf(tableOf(table)).filter((other) => on.every(([ours, theirs]) => same(other[theirs], row[ours]))))

  /* ---------- Reading ---------- */

  function fitsColumn(table: Table, column: Column, value: unknown, wanted: unknown): boolean {
    const like = (given: unknown) => keep({ ...column, isList: false, isOptional: true }, given, table.name)
    if (!isPlain(wanted)) return column.isList ? JSON.stringify(value) === JSON.stringify(wanted) : same(value, like(wanted))
    const { mode, ...checks } = wanted
    const words = (text: unknown) => (mode === 'insensitive' ? String(text).toLowerCase() : String(text))
    return Object.entries(checks).every(([check, limit]) => {
      if (limit === undefined) return true
      // As in SQL, nothing is known about an empty value: it is neither the same nor different, before nor after.
      if (check === 'not') return limit === null ? value !== null : value !== null && !fitsColumn(table, column, value, limit)
      if (value === null) return check === 'equals' && limit === null
      switch (check) {
        case 'equals': return same(value, like(limit))
        case 'in': return (limit as unknown[]).some((one) => same(value, like(one)))
        case 'notIn': return !(limit as unknown[]).some((one) => same(value, like(one)))
        case 'lt': return compare(value, like(limit)) < 0
        case 'lte': return compare(value, like(limit)) <= 0
        case 'gt': return compare(value, like(limit)) > 0
        case 'gte': return compare(value, like(limit)) >= 0
        case 'contains': return words(value).includes(words(limit))
        case 'startsWith': return words(value).startsWith(words(limit))
        case 'has': return (value as unknown[]).some((one) => same(one, like(limit)))
        case 'hasSome': return (limit as unknown[]).some((one) => (value as unknown[]).includes(one))
        case 'isEmpty': return ((value as unknown[]).length === 0) === limit
        default: throw new Error(`memory-db does not know the filter "${check}" of ${table.name}.${column.name}`)
      }
    })
  }

  function fits(table: Table, row: Row, where: Row = {}): boolean {
    return Object.entries(where).every(([key, wanted]) => {
      if (wanted === undefined) return true
      if (key === 'AND') return (listOf(wanted) as Row[]).every((one) => fits(table, row, one))
      if (key === 'OR') return (wanted as Row[]).some((one) => fits(table, row, one))
      if (key === 'NOT') return (listOf(wanted) as Row[]).every((one) => !fits(table, row, one))
      const relation = table.relations.get(key)
      if (relation) {
        const other = tableOf(relation.table)
        const found = relatedTo(row, relation)
        const { some, none, every, is, isNot, ...rest } = (wanted ?? {}) as Record<string, Row | null | undefined>
        if (relation.isList) {
          if (Object.keys(rest).length) throw new Error(`${table.name}.${key} is a list: use some, none or every`)
          return (some == null || found.some((one) => fits(other, one, some))) && (none == null || !found.some((one) => fits(other, one, none))) && (every == null || found.every((one) => fits(other, one, every)))
        }
        const [one] = found
        if (wanted === null || is === null) return one === undefined
        if (isNot !== undefined) return isNot === null ? one !== undefined : one !== undefined && !fits(other, one, isNot)
        return one !== undefined && fits(other, one, is ?? (rest as Row))
      }
      const column = table.columns.get(key)
      if (column) return fitsColumn(table, column, row[key], wanted)
      if (table.uniques.some((columns) => columns.join('_') === key) && isPlain(wanted)) return fits(table, row, wanted)
      throw new Error(`${table.name} has no "${key}"`)
    })
  }

  function byOrder(table: Table, orders: Order[]) {
    const one = (order: Order, a: Row, b: Row): number => {
      const [key, how] = Object.entries(order)[0]!
      const relation = tables.get(table.name)!.relations.get(key)
      if (relation) return byOrder(tableOf(relation.table), [how as Order])(relatedTo(a, relation)[0] ?? {}, relatedTo(b, relation)[0] ?? {})
      if (!table.columns.has(key)) throw new Error(`${table.name} has no "${key}" to sort by`)
      const way = how === 'desc' ? -1 : 1
      // Empty values are the greatest, as in PostgreSQL.
      if (a[key] == null || b[key] == null) return (a[key] == null ? (b[key] == null ? 0 : 1) : -1) * way
      return compare(a[key], b[key]) * way
    }
    return (a: Row, b: Row) => orders.map((order) => one(order, a, b)).find((result) => result !== 0) ?? 0
  }

  function shape(table: Table, row: Row, { include, select }: Args): Row {
    const out: Row = select ? {} : structuredClone(row)
    for (const [key, option] of Object.entries(select ?? include ?? {})) {
      if (!option) continue
      const relation = table.relations.get(key)
      if (key === '_count') {
        const wanted = isPlain(option) ? (option.select as Record<string, true | { where?: Row }>) : Object.fromEntries([...table.relations.values()].filter(({ isList }) => isList).map(({ name }) => [name, true as const]))
        out._count = Object.fromEntries(Object.entries(wanted).map(([name, args]) => {
          const counted = table.relations.get(name)!
          return [name, relatedTo(row, counted).filter((one) => fits(tableOf(counted.table), one, args === true ? {} : args.where)).length]
        }))
      } else if (relation) {
        const args = isPlain(option) ? (option as Args) : {}
        const other = tableOf(relation.table)
        const found = pick(other, relatedTo(row, relation), args)
        out[key] = relation.isList ? found : (found[0] ?? null)
      } else if (select && table.columns.has(key)) out[key] = structuredClone(row[key])
      else throw new Error(`${table.name} has no "${key}" to read`)
    }
    return out
  }
  function pick(table: Table, from: Row[], args: Args): Row[] {
    const { where, orderBy, skip = 0, take } = args
    const found = from.filter((row) => fits(table, row, where))
    if (orderBy) found.sort(byOrder(table, listOf(orderBy)))
    return found.slice(skip, take === undefined ? undefined : skip + take).map((row) => shape(table, row, args))
  }

  /* ---------- Writing ---------- */

  function check(table: Table, row: Row, before?: Row) {
    for (const columns of table.uniques) {
      const isTaken = columns.every((column) => row[column] !== null) && rowsOf(table).some((other) => other !== before && columns.every((column) => same(other[column], row[column])))
      if (isTaken) throw fault('P2002', `${table.name}: ${columns.join(', ')} exists already`)
    }
    for (const relation of table.relations.values()) {
      if (relation.ownsKey && relation.on.every(([ours]) => row[ours] !== null) && !relatedTo(row, relation).length) throw fault('P2003', `${table.name}.${relation.name} points to nothing`)
    }
  }

  /** Rows of other tables that are written together with this one. */
  function writeRelated(row: Row, relation: Relation, wanted: Row) {
    const other = tableOf(relation.table)
    const keys = Object.fromEntries(relation.on.map(([ours, theirs]) => [theirs, row[ours]]))
    for (const [what, value] of Object.entries(wanted)) {
      if (value === undefined) continue
      if (what === 'create') (listOf(value) as Row[]).forEach((one) => insert(other, { ...one, ...keys }))
      else if (what === 'createMany') listOf((value as { data: Row[] }).data).forEach((one) => insert(other, { ...one, ...keys }))
      else if (what === 'deleteMany') relatedTo(row, relation).filter((one) => fits(other, one, value as Row)).forEach((one) => remove(other, one))
      else throw new Error(`memory-db does not know "${what}" for ${relation.name}`)
    }
  }
  function keysOf(relation: Relation, wanted: Row): Row {
    const other = tableOf(relation.table)
    const found = wanted.create ? insert(other, wanted.create as Row) : rowsOf(other).find((one) => fits(other, one, wanted.connect as Row))
    if (!found) throw fault('P2025', `${relation.name}: nothing to connect`)
    return Object.fromEntries(relation.on.map(([ours, theirs]) => [ours, found[theirs]]))
  }

  function insert(table: Table, data: Row): Row {
    const row: Row = {}
    const related: [Relation, Row][] = []
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      const relation = table.relations.get(key)
      if (relation) {
        if (relation.ownsKey) Object.assign(row, keysOf(relation, value as Row))
        else related.push([relation, value as Row])
      } else if (table.columns.has(key)) row[key] = keep(table.columns.get(key)!, value, table.name)
      else throw new Error(`${table.name} has no column "${key}"`)
    }
    for (const column of table.columns.values()) {
      if (row[column.name] !== undefined) continue
      row[column.name] = column.makeDefault ? column.makeDefault() : column.isUpdatedAt ? tick() : column.isList ? [] : keep(column, null, table.name)
      if (column.type === 'BigInt' && row[column.name] !== null) row[column.name] = BigInt(row[column.name] as number)
    }
    check(table, row)
    rows.set(table.name, [...rowsOf(table), row])
    related.forEach(([relation, wanted]) => writeRelated(row, relation, wanted))
    return row
  }

  function change(table: Table, before: Row, data: Row): Row {
    const row = { ...before }
    const related: [Relation, Row][] = []
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue
      const relation = table.relations.get(key)
      const column = table.columns.get(key)
      if (relation) {
        if (relation.ownsKey) Object.assign(row, keysOf(relation, value as Row))
        else related.push([relation, value as Row])
      } else if (!column) throw new Error(`${table.name} has no column "${key}"`)
      else if (isPlain(value) && column.type !== 'Json') {
        const [[how, by] = ['', undefined]] = Object.entries(value)
        const now = before[key]
        const next = how === 'increment' ? (typeof now === 'bigint' ? now + BigInt(by as number) : (now as number) + (by as number)) : how === 'decrement' ? (now as number) - (by as number) : how === 'push' ? [...(now as unknown[]), ...listOf(by)] : how === 'set' ? by : undefined
        if (next === undefined) throw new Error(`memory-db does not know "${how}" for ${table.name}.${key}`)
        row[key] = keep(column, next, table.name)
      } else row[key] = keep(column, value, table.name)
    }
    for (const column of table.columns.values()) if (column.isUpdatedAt && data[column.name] === undefined) row[column.name] = tick()
    check(table, row, before)
    // A new object, so what a transaction remembers from before stays as it was.
    rows.set(table.name, rowsOf(table).map((one) => (one === before ? row : one)))
    related.forEach(([relation, wanted]) => writeRelated(row, relation, wanted))
    return row
  }

  function remove(table: Table, row: Row) {
    for (const other of tables.values()) {
      for (const relation of other.relations.values()) {
        if (!relation.ownsKey || relation.table !== table.name) continue
        for (const child of rowsOf(other).filter((one) => relation.on.every(([ours, theirs]) => same(one[ours], row[theirs])))) {
          if (relation.onDelete === 'Cascade') remove(other, child)
          else if (relation.onDelete === 'SetNull') change(other, child, Object.fromEntries(relation.on.map(([ours]) => [ours, null])))
          else throw fault('P2003', `${other.name} still needs this ${table.name}`)
        }
      }
    }
    rows.set(table.name, rowsOf(table).filter((one) => one !== row))
  }

  /* ---------- The client ---------- */

  const total = (table: Table, found: Row[], wanted: Shape) =>
    Object.fromEntries(Object.keys(wanted).map((name) => {
      if (!table.columns.has(name)) throw new Error(`${table.name} has no "${name}" to add up`)
      const values = found.map((row) => row[name]).filter((value) => value !== null)
      return [name, values.length ? values.reduce((sum, value) => (typeof value === 'bigint' ? (sum as bigint) + value : (sum as number) + (value as number)), typeof values[0] === 'bigint' ? 0n : 0) : null]
    }))

  function operations(table: Table): Record<string, (args?: Args) => unknown> {
    const all = (args: Args = {}) => pick(table, rowsOf(table), args)
    const rowsFor = (where?: Row) => rowsOf(table).filter((row) => fits(table, row, where))
    const must = <T>(found: T | undefined | null) => {
      if (found === undefined || found === null) throw fault('P2025', `${table.name}: nothing found`)
      return found
    }
    const one = (args: Args = {}) => all({ ...args, take: 1 })[0] ?? null
    return {
      findMany: all, findFirst: one, findUnique: one, findUniqueOrThrow: (args) => must(one(args)), findFirstOrThrow: (args) => must(one(args)), count: (args = {}) => rowsFor(args.where).length,
      create: (args = {}) => shape(table, insert(table, args.data as Row), args),
      createMany: ({ data = [], skipDuplicates } = {}) => {
        let count = 0
        for (const row of listOf(data)) {
          try {
            insert(table, row)
            count++
          } catch (error) {
            if (!skipDuplicates || (error as { code?: string }).code !== 'P2002') throw error
          }
        }
        return { count }
      },
      update: (args = {}) => shape(table, change(table, must(rowsFor(args.where)[0]), args.data as Row), args),
      updateMany: ({ where, data } = {}) => {
        const found = rowsFor(where)
        found.forEach((row) => change(table, row, data as Row))
        return { count: found.length }
      },
      upsert: (args = {}) => {
        const [found] = rowsFor(args.where)
        return shape(table, found ? change(table, found, args.update ?? {}) : insert(table, args.create ?? {}), args)
      },
      delete: (args = {}) => {
        const found = must(rowsFor(args.where)[0])
        remove(table, found)
        return structuredClone(found)
      },
      deleteMany: ({ where } = {}) => {
        const found = rowsFor(where)
        found.forEach((row) => remove(table, row))
        return { count: found.length }
      },
      aggregate: ({ where, _sum, _count } = {}) => {
        const found = rowsFor(where)
        return { ...(_sum ? { _sum: total(table, found, _sum) } : {}), ...(_count ? { _count: found.length } : {}) }
      },
      groupBy: ({ by = [], where, _sum, _count } = {}) => {
        const groups = new Map<string, Row[]>()
        for (const row of rowsFor(where)) {
          const key = JSON.stringify(by.map((name) => row[name]))
          groups.set(key, [...(groups.get(key) ?? []), row])
        }
        return [...groups.values()].map((found) => ({ ...Object.fromEntries(by.map((name) => [name, found[0]![name]])), ...(_sum ? { _sum: total(table, found, _sum) } : {}), ...(_count ? { _count: found.length } : {}) }))
      },
    }
  }

  /** `SELECT ... FROM <table> WHERE <column> = <value> FOR UPDATE` finds the row. Other locks are not needed here. */
  const queryRaw = (words: TemplateStringsArray, ...values: unknown[]) => {
    const found = /FROM\s+(\w+)\s+WHERE\s+(\w+)\s*=\s*$/i.exec(words[0] ?? '')
    const table = found && [...tables.values()].find(({ sqlName }) => sqlName === found[1])
    const column = table && [...table.columns.values()].find(({ sqlName }) => sqlName === found[2])
    if (found && !column) throw new Error(`No such table or column: ${words[0]}`)
    return column ? rowsOf(table).filter((row) => same(row[column.name], values[0])) : []
  }

  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const run = last.then(work)
    last = run.catch(() => undefined)
    return run
  }
  const inside = new AsyncLocalStorage<'transaction' | 'batch'>()
  /** Runs when it is awaited, as a query of Prisma does. */
  const query = (isTx: boolean, work: () => unknown): PromiseLike<unknown> & { catch: Promise<unknown>['catch']; finally: Promise<unknown>['finally'] } => {
    let started: Promise<unknown> | undefined
    const start = () =>
      (started ??= (async () => {
        const at = inside.getStore()
        if (isTx || at === 'batch') return work()
        if (at === 'transaction') throw new Error('"db" is used inside a transaction. Use its "tx", or the change is made outside of it.')
        return inTurn(async () => work())
      })())
    return { then: (done, failed) => start().then(done, failed), catch: (failed) => start().catch(failed), finally: (done) => start().finally(done) }
  }
  const transaction = (work: PromiseLike<unknown>[] | ((tx: unknown) => Promise<unknown>)) =>
    inTurn(async () => {
      const before = new Map(rows)
      try {
        if (typeof work === 'function') return await inside.run('transaction', () => work(client(true)))
        return await inside.run('batch', async () => {
          const results = []
          for (const one of work) results.push(await one)
          return results
        })
      } catch (error) {
        for (const [name, list] of before) rows.set(name, list)
        throw error
      }
    })

  const client = (isTx: boolean): unknown =>
    new Proxy({} as Record<string, unknown>, {
      get: (known, name: string) => {
        if (name === 'then') return undefined
        if (name === '$transaction') return transaction
        if (name === '$queryRaw') return (words: TemplateStringsArray, ...values: unknown[]) => query(isTx, () => queryRaw(words, ...values))
        if (name === '$executeRaw') return () => query(isTx, () => 0)
        if (name === '$disconnect') return async () => undefined
        const table = tables.get(name.charAt(0).toUpperCase() + name.slice(1))
        if (!table) throw new Error(`There is no table "${name}"`)
        return (known[name] ??= Object.fromEntries(Object.entries(operations(table)).map(([operation, run]) => [operation, (args?: Args) => query(isTx, () => run(args))])))
      },
    })
  return client(false)
}
