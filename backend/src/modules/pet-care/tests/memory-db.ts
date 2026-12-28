import { randomUUID } from 'node:crypto'

/**
 * Stands in for the few tables these tests need, so the real routes run without PostgreSQL.
 * It knows only the parts of the Prisma client that the module uses, and throws on a filter it does not know.
 */
type Row = Record<string, unknown>
type Relation = { table: string; from: string; to: string; many: boolean }
type Order = Record<string, 'asc' | 'desc'>
type Include = Record<string, boolean | { where?: Row; include?: Include; orderBy?: Order }>
type Args = { where?: Row; data?: Row; create?: Row; update?: Row; include?: Include; orderBy?: Order; take?: number }

const plain = (value: unknown) => (value instanceof Date ? value.getTime() : value)
const isFilter = (value: unknown): value is Row => typeof value === 'object' && value !== null && !(value instanceof Date)

const checks: Record<string, (value: unknown, wanted: unknown) => boolean> = {
  in: (value, wanted) => (wanted as unknown[]).includes(value),
  has: (value, wanted) => (value as unknown[]).includes(wanted),
  notIn: (value, wanted) => !(wanted as unknown[]).includes(value),
  // As in SQL, an empty value is neither before nor after anything.
  not: (value, wanted) => plain(value) !== plain(wanted),
  gte: (value, wanted) => value !== null && (plain(value) as number) >= (plain(wanted) as number),
  lte: (value, wanted) => value !== null && (plain(value) as number) <= (plain(wanted) as number),
  gt: (value, wanted) => value !== null && (plain(value) as number) > (plain(wanted) as number),
  lt: (value, wanted) => value !== null && (plain(value) as number) < (plain(wanted) as number),
}

/** `related` finds the row behind a relation, for a filter on another table. */
function matches(row: Row, where: Row = {}, related?: (field: string) => Row | null | undefined): boolean {
  return Object.entries(where).every(([name, wanted]) => {
    if (wanted === undefined) return true
    if (name === 'OR') return (wanted as Row[]).some((one) => matches(row, one, related))
    if (name === 'AND') return (wanted as Row[]).every((one) => matches(row, one, related))
    if (name === 'NOT') return !matches(row, wanted as Row, related)
    const other = related?.(name)
    if (other !== undefined) return other !== null && matches(other, wanted as Row)
    // A key of two columns, such as providerId_kind.
    if (isFilter(wanted) && !(name in row)) return matches(row, wanted)
    if (!isFilter(wanted)) return plain(row[name]) === plain(wanted)
    return Object.entries(wanted).every(([check, limit]) => {
      const run = checks[check]
      if (!run) throw new Error(`memory-db does not know the filter "${check}"`)
      return run(row[name], limit)
    })
  })
}

const relations: Record<string, Record<string, Relation>> = {
  accountSession: { account: { table: 'account', from: 'accountId', to: 'id', many: false } },
  adminSession: { user: { table: 'adminUser', from: 'userId', to: 'id', many: false } },
  petProfile: { health: { table: 'petHealthRecord', from: 'id', to: 'petId', many: true } },
  petBooking: {
    order: { table: 'order', from: 'orderId', to: 'id', many: false },
    pet: { table: 'petProfile', from: 'petId', to: 'id', many: false },
    provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false },
    service: { table: 'petService', from: 'serviceId', to: 'id', many: false },
    lines: { table: 'petBillLine', from: 'orderId', to: 'orderId', many: true },
  },
  petWalk: {
    order: { table: 'order', from: 'orderId', to: 'id', many: false },
    provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false },
    pets: { table: 'petWalkPet', from: 'orderId', to: 'orderId', many: true },
    events: { table: 'petWalkEvent', from: 'orderId', to: 'orderId', many: true },
  },
  petWalkPet: { pet: { table: 'petProfile', from: 'petId', to: 'id', many: false } },
  petStay: {
    order: { table: 'order', from: 'orderId', to: 'id', many: false },
    pet: { table: 'petProfile', from: 'petId', to: 'id', many: false },
    provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false },
    space: { table: 'petSpace', from: 'spaceId', to: 'id', many: false },
    lines: { table: 'petStayLine', from: 'orderId', to: 'orderId', many: true },
    updates: { table: 'petStayUpdate', from: 'orderId', to: 'orderId', many: true },
    contacts: { table: 'petStayContact', from: 'orderId', to: 'orderId', many: true },
    pack: { table: 'petPack', from: 'packId', to: 'orderId', many: false },
  },
  petPackOffer: { provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false }, space: { table: 'petSpace', from: 'spaceId', to: 'id', many: false } },
  petPack: {
    order: { table: 'order', from: 'orderId', to: 'id', many: false },
    pet: { table: 'petProfile', from: 'petId', to: 'id', many: false },
    provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false },
    space: { table: 'petSpace', from: 'spaceId', to: 'id', many: false },
    entries: { table: 'petPackEntry', from: 'orderId', to: 'packId', many: true },
    stays: { table: 'petStay', from: 'orderId', to: 'packId', many: true },
  },
  petService: { prices: { table: 'petServicePrice', from: 'id', to: 'serviceId', many: true } },
  petConsent: { provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false } },
  petReview: { provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false } },
  petHealthRecord: { provider: { table: 'petProvider', from: 'providerId', to: 'id', many: false } },
  petProvider: {
    documents: { table: 'petProviderDocument', from: 'id', to: 'providerId', many: true },
    hours: { table: 'petProviderHour', from: 'id', to: 'providerId', many: true },
    services: { table: 'petService', from: 'id', to: 'providerId', many: true },
  },
}

/** What the columns hold when nothing was given, as in prisma/schema/pet-care.prisma. */
const unpaid = { paymentStatus: 'due', paidOnlinePaise: 0, paidCashPaise: 0, refundPaise: 0, cancelReason: '' }
const defaults: Record<string, () => Row> = {
  order: () => ({ version: 0 }),
  petBooking: () => ({
    ...unpaid, address: null, refusalReason: '', visitNote: '', prescription: '', beforePhotos: [], afterPhotos: [], nextVisitOn: null, skinCheck: '',
  }),
  petBillLine: () => ({ status: 'approved' }),
  petWalk: () => ({
    ...unpaid, providerId: null, passedBy: [], startCodeAttempts: 0, returnCodeAttempts: 0, startedAt: null, returnedAt: null, startPhoto: '',
    returnPhoto: '', returnNote: '', meters: 0, commissionBps: 0,
  }),
  petStay: () => ({
    isTrial: false, packId: null, paymentStatus: 'due', paidOnlinePaise: 0, refundPaise: 0, cancelReason: '', payBy: null, startCodeAttempts: 0, returnCodeAttempts: 0, checkedInAt: null,
    handoverNote: '', handoverPhotos: [], report: '', returnPhotos: [], returnedAt: null, returnedTo: '',
  }),
  petPack: () => ({ endsOn: null, paidOnlinePaise: 0, refundPaise: 0, cancelReason: '' }),
  petPackEntry: () => ({ note: '' }),
  petStayLine: () => ({ status: 'approved', receipt: '' }),
  petIncident: () => ({ status: 'open', resolution: '', latitude: null, longitude: null, closedAt: null }),
  petReview: () => ({ isHidden: false }),
  petConsent: () => ({ grantedAt: new Date() }),
  petProfile: () => ({ isArchived: false }),
  petHealthRecord: () => ({ filePath: '', fileName: '', providerId: null, orderId: null, vaccine: '' }),
  petProvider: () => ({
    approvalStatus: 'pending', rejectionReason: '', isActive: false, isAccepting: true, commissionBps: 0, ratingSum: 0, ratingCount: 0, stayCancels: 0, closedDays: [], requestedAt: new Date(),
  }),
}

/** The columns that can be there only once, for `skipDuplicates`. */
const uniques: Record<string, string[]> = {
  order: ['customerId', 'idempotencyKey'], petReview: ['orderId'], petWalkPoint: ['orderId', 'at'], petWalkEvent: ['id'], walletEntry: ['reference'],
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

  const table = (name: string) => {
    const all = () => (rows[name] ??= [])
    const relatedTo = (row: Row) => (field: string) => {
      const relation = relations[name]?.[field]
      return relation && !relation.many ? ((rows[relation.table] ?? []).find((one) => one[relation.to] === row[relation.from]) ?? null) : undefined
    }
    const fits = (row: Row, where?: Row) => matches(row, where, relatedTo(row))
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
    const create = ({ data, include }: Args) => {
      // Each row is a little later than the one before, so the order is certain.
      const row = { id: randomUUID(), createdAt: new Date(clock++), ...defaults[name]?.(), ...data } as Row
      if (name === 'order') row.totalPaise = BigInt(row.totalPaise as number)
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
        const isThere = (one: Row) => skipDuplicates && uniques[name] && all().some((row) => uniques[name]!.every((column) => plain(row[column]) === plain(one[column])))
        const fresh = data.filter((one) => !isThere(one))
        fresh.forEach((one) => create({ data: one }))
        return { count: fresh.length }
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
