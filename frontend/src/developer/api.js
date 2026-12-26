/* The calls the Aodo pages make, answered by Infinity's backend. */
import { z } from "zod"
import { developerAccountsSchema, developerOverviewSchema, envSettingsSchema, moduleFlagsSchema, serverSettingsSchema, sessionSchema } from "@shared/contracts/admin"
import { ApiRequestError, errorSchema } from "@shared/contracts/http"
import { landingSoundStateSchema, orderSoundListSchema } from "@shared/contracts/sounds"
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

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:5000/api/v1"

/* The API client only sends JSON, so a new sound's file is sent from here, with the developer's sign-in. */
const uploadSound = async (path, schema, name, file) => {
  const session = sessionSchema.safeParse(JSON.parse(localStorage.getItem("infinity.developer.session") ?? "null"))
  const form = new FormData()
  form.append("name", name)
  form.append("file", file)
  const response = await fetch(`${API_BASE}/developer${path}`, {
    method: "POST",
    headers: session.success ? { Authorization: `Bearer ${session.data.token}` } : {},
    body: form,
  })
  const json = await response.json().catch(() => undefined)
  const failure = errorSchema.safeParse(json)
  if (failure.success) {
    if (response.status === 401) await developerSession.logout()
    throw new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors)
  }
  const saved = z.object({ success: z.literal(true), data: schema }).safeParse(json)
  if (!saved.success) throw new ApiRequestError(response.status, "The sound could not be saved.", "BAD_RESPONSE")
  return saved.data.data
}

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
  landingSound: () => developerSession.request("/landing-sound", landingSoundStateSchema),
  uploadLandingSound: (name, file) => uploadSound("/landing-sound", landingSoundStateSchema, name, file),
  switchLandingSound: (isOn) => developerSession.request("/landing-sound", landingSoundStateSchema, { method: "PATCH", body: { isOn } }),
  deleteLandingSound: () => developerSession.request("/landing-sound", landingSoundStateSchema, { method: "DELETE" }),
  orderSounds: () => developerSession.request("/order-sounds", orderSoundListSchema),
  uploadOrderSound: (name, file) => uploadSound("/order-sounds", orderSoundListSchema, name, file),
  setActiveOrderSound: (id) => developerSession.request("/order-sounds/active", orderSoundListSchema, { method: "PUT", body: { id } }),
  deleteOrderSound: (id) => developerSession.request(`/order-sounds/${encodeURIComponent(id)}`, orderSoundListSchema, { method: "DELETE" }),
  appKeys: async () => ({ canSave: false, apps: APPS }),
  saveAppKeys: notBuilt,
  appKeyHistory: notBuilt,
  imageStorage: async () => ({ provider: "local", cloudinaryConfigured: false, nodeEnv: "development" }),
  setImageStorage: notBuilt,
}

/* The shape the page expects from Aodo's HTTP client, including for errors. */
const envCall = async (options) => {
  try {
    return { data: { success: true, data: await developerSession.request("/env-settings", envSettingsSchema, options) } }
  } catch (error) {
    throw Object.assign(error, { response: { data: { message: error.message } } })
  }
}
/* backend/.env is shown read only: it is edited in the file itself. */
const noServerEnv = async () => { throw Object.assign(new Error("Not available"), { response: { status: 403 } }) }
const serverEnv = async () => ({ data: { success: true, data: await developerSession.request("/server-env", serverSettingsSchema) } })
const noReload = async () => { throw Object.assign(new Error(NOT_BUILT), { response: { data: { message: "Reload is not needed: saved keys are stored right away." } } }) }

export const developerEnvAPI = {
  getEnvSettings: () => envCall(),
  getServerEnv: serverEnv,
  updateEnvSettings: (body) => envCall({ method: "PATCH", body }),
  updateServerEnv: noServerEnv,
  reloadServers: noReload,
}

export const errText = (err, fallback) => (z.instanceof(Error).safeParse(err).success ? err.message : fallback)
