import { db } from '../../config/database'
import type { Prisma } from '../../generated/prisma/client'

/**
 * A captain does one job at a time, over all modules. Modules cannot ask each other, so this reads the job of every one
 * of them. A new kind of job for captains has to be added to the query below.
 */

/** Statuses in which a Food or Grocery order is over. Their tests compare this with the flow of the module. */
export const overStates = ['delivered', 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin']
/** Statuses in which a captain still has a Beauty order. */
export const beautyLiveStates = ['ready', 'reached_pickup', 'picked_up', 'reached_drop']
/** Statuses in which a captain still has a Laundry journey. */
export const laundryLiveStates = ['assigned', 'arrived', 'carrying']

type Reader = Pick<Prisma.TransactionClient, '$queryRaw'>

/** One question for all modules, as the Captain app asks for offers every few seconds. */
const jobsOf = (reader: Reader, driverIds: string[]) => reader.$queryRaw<{ driverId: string; jobId: string }[]>`
  SELECT live_driver_id AS "driverId", order_id AS "jobId" FROM taxi_rides
  WHERE live_driver_id = ANY(${driverIds}::uuid[])
  UNION ALL
  SELECT f.driver_id, f.order_id FROM food_orders f JOIN orders o ON o.id = f.order_id
  WHERE f.driver_id = ANY(${driverIds}::uuid[]) AND o.status <> ALL(${overStates}::text[])
  UNION ALL
  SELECT g.driver_id, g.order_id FROM grocery_orders g JOIN orders o ON o.id = g.order_id
  WHERE g.driver_id = ANY(${driverIds}::uuid[]) AND o.status <> ALL(${overStates}::text[])
  UNION ALL
  SELECT b.driver_id, b.order_id FROM beauty_sales b JOIN orders o ON o.id = b.order_id
  WHERE b.driver_id = ANY(${driverIds}::uuid[]) AND o.status = ANY(${beautyLiveStates}::text[])
  UNION ALL
  SELECT driver_id, id FROM laundry_tasks
  WHERE driver_id = ANY(${driverIds}::uuid[]) AND status = ANY(${laundryLiveStates}::text[])`

/** Those of these captains who have a job of any module now. */
export async function busyDrivers(driverIds: string[]) {
  if (!driverIds.length) return new Set<string>()
  return new Set((await jobsOf(db, driverIds)).map(({ driverId }) => driverId))
}

export const isBusy = async (driverId: string) => (await busyDrivers([driverId])).has(driverId)

/**
 * Call this in the transaction that gives a captain a job. False when they have another one. Two jobs for one captain wait
 * for each other here, also of different modules, so they cannot both be given. `jobId` is the id of the order or journey.
 */
export async function claimDriver(tx: Pick<Prisma.TransactionClient, '$queryRaw' | '$executeRaw'>, driverId: string, jobId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`driver_job|${driverId}`}))`
  return (await jobsOf(tx, [driverId])).every((job) => job.jobId === jobId)
}
