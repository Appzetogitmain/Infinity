import type { RequestHandler } from 'express'
import allModules from '@contracts/modules.json'
import { db } from '../../config/database'
import { ApiError } from '../../utils/ApiError'

export async function getModuleFlags() {
  const rows = await db.moduleSetting.findMany()
  const enabled = new Map(rows.map((row) => [row.moduleId, row.isEnabled]))
  return allModules.map(({ id, name }) => ({ id, name, enabled: enabled.get(id) ?? true }))
}

export async function setModuleFlags(changes: Record<string, boolean>) {
  const unknown = Object.keys(changes).filter((id) => !allModules.some((m) => m.id === id))
  if (unknown.length) {
    throw ApiError.validation(Object.fromEntries(unknown.map((id) => [id, 'Unknown module.'])))
  }
  await db.$transaction(
    Object.entries(changes).map(([moduleId, isEnabled]) =>
      db.moduleSetting.upsert({
        where: { moduleId },
        create: { moduleId, isEnabled },
        update: { isEnabled },
      })
    )
  )
  return getModuleFlags()
}

/** A switched-off module answers 404, as if it did not exist. */
export const requireModuleEnabled =
  (moduleId: string): RequestHandler =>
  async (_req, _res, next) => {
    const row = await db.moduleSetting.findUnique({ where: { moduleId } })
    if (row && !row.isEnabled) throw ApiError.notFound('Route')
    next()
  }
