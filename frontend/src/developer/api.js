/* The calls the Aodo pages make, answered by Infinity's backend. */
import { z } from "zod"
import { developerAccountsSchema, developerOverviewSchema, moduleFlagsSchema } from "@shared/contracts/admin"
import { developerSession } from "../shell/session"

const flagsOf = (modules) => Object.fromEntries(modules.map((m) => [m.id, m.enabled]))
const NOT_BUILT = "This page is not connected to a backend yet, so nothing is saved."
const notBuilt = async () => { throw new Error(NOT_BUILT) }

/* Screens whose backend does not exist yet: they open empty and refuse to save. */
const APPS = ["customer", "vendor", "driver"].map((id) => ({
  id,
  name: `${id[0].toUpperCase()}${id.slice(1)} app`,
  packageName: `com.infinity.${id}`,
  keystore: `${id}-upload.jks`,
  prefix: `INFINITY_${id.toUpperCase()}`,
  fields: { storePassword: "", keyAlias: "", keyPassword: "", mapsApiKey: "", sha1: "", sha256: "", googleServicesJson: "", notes: "" },
  custom: [], unreadable: [], historyCount: 0, updatedAt: null,
}))

export const developerAPI = {
  logout: () => developerSession.logout(),
  overview: async () => {
    const data = await developerSession.request("/overview", developerOverviewSchema)
    const up = (s) => (s === "up" ? "ok" : "down")
    return {
      health: { status: data.services.database === "up" && data.services.redis === "up" ? "UP" : "DEGRADED", database: up(data.services.database), redis: up(data.services.redis) },
      server: { ...data, time: new Date().toISOString() },
      modules: data.modules,
    }
  },
  getFeatureFlags: async () => {
    const modules = await developerSession.request("/feature-flags", moduleFlagsSchema)
    return { flags: flagsOf(modules), modules }
  },
  updateFeatureFlags: async (patch) => {
    const modules = await developerSession.request("/feature-flags", moduleFlagsSchema, { method: "PATCH", body: patch })
    return { flags: flagsOf(modules), modules }
  },
  accounts: async () => ({ accounts: await developerSession.request("/accounts", developerAccountsSchema) }),
  appKeys: async () => ({ canSave: false, apps: APPS }),
  saveAppKeys: notBuilt,
  appKeyHistory: notBuilt,
  imageStorage: async () => ({ provider: "local", cloudinaryConfigured: false, nodeEnv: "development" }),
  setImageStorage: notBuilt,
}

const empty = (data) => ({ data: { success: true, data } })
export const developerEnvAPI = {
  getEnvSettings: async () => empty({ keys: {}, canSave: false }),
  getServerEnv: async () => empty({}),
  updateEnvSettings: notBuilt,
  updateServerEnv: notBuilt,
  reloadServers: notBuilt,
}

export const errText = (err, fallback) => (z.instanceof(Error).safeParse(err).success ? err.message : fallback)
