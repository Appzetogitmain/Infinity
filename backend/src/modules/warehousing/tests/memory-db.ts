import { randomUUID } from 'node:crypto'
import { defaultsOf, relations, uniques } from './schema'

/**
 * A copy of the one of Pet Care, because modules do not import each other. This one also filters through several tables.
 * Stands in for the few tables these tests need, so the real routes run without PostgreSQL.
 * It knows only the parts of the Prisma client that the module uses, and throws on a filter it does not know.
 * The relations, defaults and unique columns come from prisma/schema, so a new table needs nothing here.
 */
type Row = Record<string, unknown>
type Order = Record<string, 'asc' | 'desc'>
type Include = Record<string, boolean | { where?: Row; include?: Include; orderBy?: Order }>
type Args = { where?: Row; data?: Row; create?: Row; update?: Row; include?: Include; orderBy?: Order; take?: number }

const plain = (value: unknown) => (value instanceof Date ? value.getTime() : value)
const isFilter = (value: unknown): value is Row => typeof value === 'object' && value !== null && !(value instanceof Date)

const checks: Record<string, (value: unknown, wanted: unknown) => boolean> = {
  in: (value, wanted) => (wanted as unknown[]).includes(value),
  has: (value, wanted) => (value as unknown[]).includes(wanted),
  hasSome: (value, wanted) => (wanted as unknown[]).some((one) => (value as unknown[]).includes(one)),
  contains: (value, wanted) => String(value).toLowerCase().includes(String(wanted).toLowerCase()),
  mode: () => true,
  notIn: (value, wanted) => !(wanted as unknown[]).includes(value),
  // As in SQL, an empty value is neither before nor after anything.
  not: (value, wanted) => plain(value) !== plain(wanted),
  gte: (value, wanted) => value !== null && (plain(value) as number) >= (plain(wanted) as number),
  lte: (value, wanted) => value !== null && (plain(value) as number) <= (plain(wanted) as number),
  gt: (value, wanted) => value !== null && (plain(value) as number) > (plain(wanted) as number),
  lt: (value, wanted) => value !== null && (plain(value) as number) < (plain(wanted) as number),
}

/** `related` finds the rows behind a relation, for a filter on another table. */
type Related = (field: string) => { rows: Row[]; many: boolean; next: (row: Row) => Related } | undefined
function matches(row: Row, where: Row = {}, related: Related): boolean {
  return Object.entries(where).every(([name, wanted]) => {
    if (wanted === undefined) return true
    if (name === 'OR') return (wanted as Row[]).some((one) => matches(row, one, related))
    if (name === 'AND') return (wanted as Row[]).every((one) => matches(row, one, related))
    if (name === 'NOT') return !matches(row, wanted as Row, related)
    const other = related(name)
    if (other) {
      const filter = (other.many ? (wanted as { some: Row }).some : wanted) as Row
      return other.rows.some((one) => matches(one, filter, other.next(one)))
    }
    // A key of two columns, such as providerId_kind.
    if (isFilter(wanted) && !(name in row)) return matches(row, wanted, related)
    if (!isFilter(wanted)) return plain(row[name]) === plain(wanted)
    return Object.entries(wanted).every(([check, limit]) => {
      const run = checks[check]
      if (!run) throw new Error(`memory-db does not know the filter "${check}"`)
      return run(row[name], limit)
    })
  })
}

/** `{ increment: 1 }` adds. An order keeps its total as a bigint, as PostgreSQL gives it. */
const change = (row: Row, data: Row = {}) => {
  for (const [column, value] of Object.entries(data)) {
    if (value === undefined) continue
    const isAdded = isFilter(value) && 'increment' in value
    row[column] = isAdded ? (row[column] as number) + (value.increment as number) : value
  }
  return row
}

export function memoryDb() {
  const rows: Record<string, Row[]> = {}
  let clock = Date.now()

  const relatedTo = (name: string) => (row: Row): Related => (field) => {
    const relation = relations[name]?.[field]
    if (!relation) return undefined
    return { rows: (rows[relation.table] ?? []).filter((one) => one[relation.to] === row[relation.from]), many: relation.many, next: relatedTo(relation.table) }
  }

  const table = (name: string) => {
    const all = () => (rows[name] ??= [])
    const fits = (row: Row, where?: Row) => matches(row, where, relatedTo(name)(row))
    const withRelations = (row: Row, include: Include = {}): Row => ({
      ...row,
      ...Object.fromEntries(
        Object.entries(include).map(([field, options]) => {
          const { table: other, from, to, many } = relations[name]![field]!
          const { where, ...rest } = typeof options === 'object' ? options : {}
          const found = table(other).all({ ...rest, where: { ...where, [to]: row[from] } })
          return [field, many ? found : (found[0] ?? null)]
        })
      ),
    })
    const find = ({ where, include, orderBy, take }: Args = {}) => {
      const [[column, direction] = ['createdAt', 'asc']] = Object.entries(orderBy ?? {})
      return all()
        .filter((row) => fits(row, where))
        .sort((a, b) => (Number(plain(a[column])) - Number(plain(b[column]))) * (direction === 'desc' ? -1 : 1))
        .slice(0, take)
        .map((row) => withRelations(row, include))
    }
    /** A row with the same unique columns. As in SQL, an empty value is never the same as another one. */
    const isThere = (one: Row) =>
      (uniques[name] ?? []).some((columns) => columns.every((column) => one[column] != null) && all().some((row) => columns.every((column) => plain(row[column]) === plain(one[column]))))
    const create = ({ data, include }: Args) => {
      // Each row is a little later than the one before, so the order is certain.
      // It follows a calendar that the test moves.
      if (Math.abs(Date.now() - clock) > 3_600_000) clock = Date.now()
      const row = { id: randomUUID(), ...defaultsOf(name), createdAt: new Date(clock++), ...data } as Row
      if (name === 'order') row.totalPaise = BigInt(row.totalPaise as number)
      if (isThere(row)) throw Object.assign(new Error(`${name} has this row already`), { code: 'P2002' })
      all().push(row)
      return withRelations(row, include)
    }
    const update = ({ where, data, include }: Args) => {
      const row = all().find((one) => fits(one, where))
      if (!row) throw new Error(`${name} has no such row`)
      return withRelations(change(row, data), include)
    }
    return {
      all: find,
      findMany: async (args?: Args) => find(args),
      findFirst: async (args: Args) => find(args)[0] ?? null,
      findUnique: async (args: Args) => find(args)[0] ?? null,
      findUniqueOrThrow: async (args: Args) => find(args)[0]!,
      findFirstOrThrow: async (args: Args) => find(args)[0]!,
      count: async (args?: Args) => find(args).length,
      create: async (args: Args) => create(args),
      update: async (args: Args) => update(args),
      upsert: async ({ where, create: fresh, update: change }: Args) =>
        all().some((row) => fits(row, where)) ? update({ where, data: change! }) : create({ data: fresh! }),
      updateMany: async ({ where, data }: Args) => {
        const found = all().filter((row) => fits(row, where))
        found.forEach((row) => change(row, data))
        return { count: found.length }
      },
      createMany: async ({ data, skipDuplicates }: { data: Row[]; skipDuplicates?: boolean }) => {
        const before = all().length
        for (const one of data) if (!skipDuplicates || !isThere(one)) create({ data: one })
        return { count: all().length - before }
      },
      deleteMany: async ({ where }: Args) => {
        const kept = all().filter((row) => !fits(row, where))
        const count = all().length - kept.length
        rows[name] = kept
        return { count }
      },
    }
  }

  const tables: Record<string, ReturnType<typeof table>> = {}
  let last: Promise<unknown> = Promise.resolve()
  /** One after another, as the row locks do it for the rows that matter. When it throws, everything is as before. */
  const transaction = (work: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>)) => {
    if (Array.isArray(work)) return Promise.all(work)
    const run = last.then(async () => {
      const before = Object.entries(rows).map(([name, list]) => [name, list.map((row) => ({ ...row }))] as const)
      try {
        return await work(client)
      } catch (error) {
        for (const name of Object.keys(rows)) rows[name] = []
        for (const [name, list] of before) rows[name] = list
        throw error
      }
    })
    last = run.catch(() => undefined)
    return run
  }
  const client: unknown = new Proxy({ $transaction: transaction, $queryRaw: async () => [], rows } as Record<string, unknown>, {
    get: (known, name: string) => known[name] ?? (tables[name] ??= table(name)),
  })
  return client
}
