import type { RequestHandler } from 'express'
import allModules from '@contracts/modules.json'
import { db } from '../../config/database'
import { ApiError } from '../../utils/ApiError'

export async function getModuleFlags() {
  const rows = await db.moduleSetting.findMany()
  const enabled = new Map(rows.map((row) => [row.moduleId, row.isEnabled]))
  return allModules.map(({ id, name }) => ({ id, name, enabled: enabled.get(id) ?? true }))
}

/** The admin's switch is saved as a second row of its own, so the module's server stays on. */
const shownRow = (moduleId: string) => `shown:${moduleId}`

/** Each module with both switches: the developer's (`enabled`) and the admin's (`shown`). */
export async function getModuleVisibility() {
  const rows = await db.moduleSetting.findMany()
  const on = new Map(rows.map((row) => [row.moduleId, row.isEnabled]))
  return allModules.map(({ id, name }) => ({ id, name, enabled: on.get(id) ?? true, shown: on.get(shownRow(id)) ?? true }))
}

/** What the apps show: modules that both switches leave on. */
export async function getShownModules() {
  return (await getModuleVisibility()).filter((module) => module.enabled && module.shown).map((module) => module.id)
}

export async function setModulesShown(changes: Record<string, boolean>) {
  checkKnown(changes)
  await save(Object.entries(changes).map(([id, shown]) => [shownRow(id), shown]))
  return getModuleVisibility()
}

function checkKnown(changes: Record<string, boolean>) {
  const unknown = Object.keys(changes).filter((id) => !allModules.some((m) => m.id === id))
  if (unknown.length) {
    throw ApiError.validation(Object.fromEntries(unknown.map((id) => [id, 'Unknown module.'])))
  }
}

const save = (rows: [string, boolean][]) =>
  db.$transaction(
    rows.map(([moduleId, isEnabled]) =>
      db.moduleSetting.upsert({
        where: { moduleId },
        create: { moduleId, isEnabled },
        update: { isEnabled },
      })
    )
  )

export async function setModuleFlags(changes: Record<string, boolean>) {
  checkKnown(changes)
  await save(Object.entries(changes))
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
