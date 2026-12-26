import { useRef, useState } from "react"
import { Info, Loader2, Music, Play, Square, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { ApiRequestError } from "@shared/contracts/http"
import { newOrderSoundSchema } from "@shared/contracts/sounds"
import { photoUrl } from "../../shell/session"
import { developerAPI, errText } from "../api"
import { LoadState, PageHeader, Panel, RefreshButton, useLoad } from "../components/Page"

const MAX_BYTES = 5 * 1024 * 1024

/** What is wrong with a chosen file, or "" when it can be sent. */
const fileProblem = (file) => {
  if (!file) return "Choose a sound file."
  if (!/\.(mp3|wav|ogg|m4a)$/i.test(file.name)) return "Only MP3, WAV, OGG and M4A files can be used."
  if (!file.size) return "This file is empty."
  if (file.size > MAX_BYTES) return "This file is larger than 5 MB. Choose a shorter or smaller sound."
  return ""
}

/** The sound that plays in a loop on the website's first page. */
export default function WebsiteSound() {
  const state = useLoad(developerAPI.landingSound, "Could not load the website sound")
  const { data, setData, loading, reload } = state
  const [busy, setBusy] = useState("") // "upload", "switch" or "delete"
  const busyRef = useRef(false) // guards a double click before the page re-renders as disabled
  const [name, setName] = useState("")
  const [file, setFile] = useState(null)
  const [problem, setProblem] = useState("")
  const fileInput = useRef(null)
  const locked = Boolean(busy) || loading

  /** One change at a time; the server answers every change with the new state. */
  const save = async (key, call, done, failed) => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(key)
    try {
      setData(await call())
      toast.success(done)
      return true
    } catch (err) {
      const field = err instanceof ApiRequestError ? (err.fieldErrors?.file ?? err.fieldErrors?.name) : undefined
      toast.error(field ?? errText(err, failed))
      return false
    } finally {
      busyRef.current = false
      setBusy("")
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (locked) return
    const checked = newOrderSoundSchema.safeParse({ name })
    const wrong = checked.success ? fileProblem(file) : checked.error.issues[0].message
    setProblem(wrong)
    if (wrong) return
    if (await save("upload", () => developerAPI.uploadLandingSound(checked.data.name, file), "Sound added. The website plays it now.", "Could not upload the sound")) {
      setName("")
      setFile(null)
      fileInput.current.value = ""
    }
  }

  const toggle = (isOn) =>
    save("switch", () => developerAPI.switchLandingSound(isOn), isOn ? "The website plays the sound again" : "The sound is stopped on the website", "Could not change the sound")

  const remove = () => {
    if (window.confirm("Delete this sound? The website goes silent.")) {
      save("delete", developerAPI.deleteLandingSound, "Sound deleted", "Could not delete the sound")
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Music}
        title="Website Sound"
        description="Plays in a loop on the website's first page. Here you turn it off for everyone; a visitor can stop it for themselves."
        action={<RefreshButton loading={locked} onClick={reload} />}
      />
      <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" /> Browsers allow sound only after a visitor's first click, tap or key press. Open pages follow a change within 30 seconds.
      </p>

      <LoadState {...state}>
        {() => (
          <div className="space-y-4">
            <Panel>
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Sound</h2>
              {data.sound ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="min-w-40 flex-1 truncate text-sm font-semibold text-slate-900">{data.sound.name}</p>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${data.sound.isOn ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-700"}`}>
                      {data.sound.isOn ? "Playing on website" : "Stopped"}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggle(!data.sound.isOn)}
                      disabled={locked}
                      className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                    >
                      {busy === "switch" ? <Loader2 className="h-4 w-4 animate-spin" /> : data.sound.isOn ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      {data.sound.isOn ? "Stop on website" : "Play on website"}
                    </button>
                    <button type="button" onClick={remove} disabled={locked} aria-label="Delete the sound" className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <audio controls preload="none" src={photoUrl(data.sound.path)} className="w-full" />
                </div>
              ) : (
                <p className="text-sm text-slate-500">No sound yet. The website is silent.</p>
              )}
            </Panel>
            <Panel>
              <h2 className="text-sm font-semibold text-slate-900">{data.sound ? "Replace the sound" : "Add a sound"}</h2>
              <p className="mt-0.5 text-xs text-slate-500">MP3, WAV, OGG or M4A, up to 5 MB.</p>
              <form onSubmit={submit} noValidate className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
                <label className="block text-sm font-medium text-slate-700">
                  Name
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={40}
                    placeholder="For example, Welcome music"
                    className="mt-1 h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm font-normal outline-none focus:border-neutral-900"
                  />
                </label>
                <label className="block min-w-0 text-sm font-medium text-slate-700">
                  Sound file
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".mp3,.wav,.ogg,.m4a"
                    onChange={(event) => {
                      const chosen = event.target.files?.[0] ?? null
                      setFile(chosen)
                      setProblem(chosen ? fileProblem(chosen) : "")
                    }}
                    className="mt-1 block h-10 w-full rounded-lg border border-neutral-200 p-1.5 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-neutral-100 file:px-3 file:py-1 file:text-sm"
                  />
                </label>
                <button type="submit" disabled={locked} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50">
                  {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                  {busy === "upload" ? "Uploading" : "Upload"}
                </button>
              </form>
              {problem && <p role="alert" className="mt-2 text-sm text-red-600">{problem}</p>}
            </Panel>
          </div>
        )}
      </LoadState>
    </div>
  )
}
