import { useEffect, useRef, useState } from "react"
import { CheckCircle2, Info, Loader2, Play, Square, Trash2, Upload, Volume2 } from "lucide-react"
import { toast } from "sonner"
import { ApiRequestError } from "@shared/contracts/http"
import { BUILT_IN_SOUND, newOrderSoundSchema } from "@shared/contracts/sounds"
import { photoUrl } from "../../shell/session"
import { developerAPI, errText } from "../api"
import { LoadState, PageHeader, Panel, RefreshButton, useLoad } from "../components/Page"
import { Dialog, DialogContent, DialogTitle } from "../ui"

const MAX_BYTES = 1024 * 1024
const DEFAULT_NAME = "Infinity chime (default)"
const BUILT_IN_URL = `${import.meta.env.BASE_URL}sounds/order_chime.wav`

const nameOf = (sound) => (sound.id === BUILT_IN_SOUND ? DEFAULT_NAME : sound.name)

/** What is wrong with a chosen file, or "" when it can be sent. */
const fileProblem = (file) => {
  if (!file) return "Choose a sound file."
  if (!/\.(mp3|wav|ogg|m4a)$/i.test(file.name)) return "Only MP3, WAV, OGG and M4A files can be used."
  if (!file.size) return "This file is empty."
  if (file.size > MAX_BYTES) return "This file is larger than 1 MB. Choose a shorter or smaller sound."
  return ""
}

/** Plays one sound at a time, once, so a developer can hear it before choosing it. */
function usePreview() {
  const [playing, setPlaying] = useState(null)
  const audioRef = useRef(null)

  const stop = () => {
    audioRef.current?.pause()
    audioRef.current = null
    setPlaying(null)
  }

  const play = (sound) => {
    stop()
    const audio = new Audio(sound.path ? photoUrl(sound.path) : BUILT_IN_URL)
    // A sound that was stopped or replaced must not report anything.
    const fail = () => {
      if (audioRef.current !== audio) return
      stop()
      toast.error("Could not play this sound")
    }
    audio.onended = () => { if (audioRef.current === audio) stop() }
    audio.onerror = fail
    audioRef.current = audio
    setPlaying(sound.id)
    audio.play().catch(fail)
  }

  useEffect(() => () => {
    audioRef.current?.pause()
    audioRef.current = null
  }, [])

  return { playing, play, stop }
}

function SoundRow({ sound, active, playing, busy, locked, onPlay, onStop, onUse, onDelete }) {
  const builtIn = sound.id === BUILT_IN_SOUND
  const name = nameOf(sound)
  return (
    <li className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${active ? "border-blue-600 bg-blue-50/60 ring-1 ring-blue-600" : "border-slate-200"}`}>
      <button
        type="button"
        onClick={playing ? onStop : onPlay}
        aria-label={`${playing ? "Stop" : "Play"} ${name}`}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${playing ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
      >
        {playing ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      {/* At least this wide, so on a phone the buttons move to their own line instead of squeezing the name. */}
      <div className="min-w-40 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
        <p className="text-xs text-slate-500">{builtIn ? "Comes with the apps" : "Uploaded"}</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {active ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-2.5 py-1 text-xs font-medium text-white">
            <CheckCircle2 className="h-3.5 w-3.5" /> Active
          </span>
        ) : (
          <button
            type="button"
            onClick={onUse}
            disabled={locked}
            className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-800 hover:bg-neutral-100 disabled:opacity-50"
          >
            {busy === `use:${sound.id}` && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy === `use:${sound.id}` ? "Saving" : "Use this sound"}
          </button>
        )}
        {!builtIn && (
          <button
            type="button"
            onClick={onDelete}
            disabled={locked}
            aria-label={`Delete ${name}`}
            className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </li>
  )
}

function UploadForm({ busy, locked, onUpload }) {
  const [name, setName] = useState("")
  const [file, setFile] = useState(null)
  const [problem, setProblem] = useState("")
  const fileInput = useRef(null)

  const pick = (event) => {
    const chosen = event.target.files?.[0] ?? null
    setFile(chosen)
    setProblem(chosen ? fileProblem(chosen) : "")
  }

  const submit = async (event) => {
    event.preventDefault()
    if (locked) return
    const checked = newOrderSoundSchema.safeParse({ name })
    const wrong = checked.success ? fileProblem(file) : checked.error.issues[0].message
    setProblem(wrong)
    if (wrong) return
    if (await onUpload(checked.data.name, file)) {
      setName("")
      setFile(null)
      fileInput.current.value = ""
    }
  }

  return (
    <Panel>
      <h2 className="text-sm font-semibold text-slate-900">Add a sound</h2>
      <p className="mt-0.5 text-xs text-slate-500">MP3, WAV, OGG or M4A, up to 1 MB. A short sound works best, because the apps repeat it until the order is answered.</p>
      <form onSubmit={submit} noValidate className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="block text-sm font-medium text-slate-700">
          Name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="For example, Shop bell"
            className="mt-1 h-10 w-full rounded-lg border border-neutral-200 px-3 text-sm font-normal outline-none focus:border-neutral-900"
          />
        </label>
        <label className="block min-w-0 text-sm font-medium text-slate-700">
          Sound file
          <input
            ref={fileInput}
            type="file"
            accept=".mp3,.wav,.ogg,.m4a"
            onChange={pick}
            className="mt-1 block h-10 w-full rounded-lg border border-neutral-200 p-1.5 text-sm font-normal file:mr-3 file:rounded-md file:border-0 file:bg-neutral-100 file:px-3 file:py-1 file:text-sm"
          />
        </label>
        <button
          type="submit"
          disabled={locked}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
        >
          {busy === "upload" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {busy === "upload" ? "Uploading" : "Upload"}
        </button>
      </form>
      {problem && <p role="alert" className="mt-2 text-sm text-red-600">{problem}</p>}
    </Panel>
  )
}

/** The sound that rings for a new order in the Vendor and Captain apps. */
export default function OrderSounds() {
  const state = useLoad(developerAPI.orderSounds, "Could not load the order sounds")
  const { data, setData, loading, reload } = state
  const preview = usePreview()
  const [busy, setBusy] = useState("") // "upload", "use:<id>" or "delete:<id>"
  const busyRef = useRef(false) // guards a double click before the page re-renders as disabled
  const [doomed, setDoomed] = useState(null) // the sound waiting for "Delete" to be confirmed
  const locked = Boolean(busy) || loading

  /** One change at a time; the server answers every change with the new list. */
  const save = async (key, call, done, failed) => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(key)
    try {
      setData(await call())
      toast.success(done)
      return true
    } catch (err) {
      // A refused upload says why next to the field, not in the message.
      const field = err instanceof ApiRequestError ? (err.fieldErrors?.file ?? err.fieldErrors?.name) : undefined
      toast.error(field ?? errText(err, failed))
      return false
    } finally {
      busyRef.current = false
      setBusy("")
    }
  }

  const use = (sound) =>
    save(`use:${sound.id}`, () => developerAPI.setActiveOrderSound(sound.id), `${nameOf(sound)} now rings for new orders`, "Could not change the sound")

  const upload = (name, file) =>
    save("upload", () => developerAPI.uploadOrderSound(name, file), `${name} added. Press "Use this sound" to make it ring.`, "Could not upload the sound")

  const remove = async () => {
    const sound = doomed
    if (preview.playing === sound.id) preview.stop()
    const deleted = await save(`delete:${sound.id}`, () => developerAPI.deleteOrderSound(sound.id), `${sound.name} deleted`, "Could not delete the sound")
    if (deleted) setDoomed(null)
  }

  const closeConfirm = () => { if (!busyRef.current) setDoomed(null) }
  const deleting = busy.startsWith("delete:")

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Volume2}
        title="Order Sounds"
        description="The sound that rings for a new order in the Vendor and Captain apps."
        action={<RefreshButton loading={locked} onClick={reload} />}
      />
      <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" /> Apps pick up a change within a few minutes of being opened.
      </p>

      <LoadState {...state}>
        {() => (
          <div className="space-y-4">
            <Panel>
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Sounds</h2>
              <ul className="space-y-2">
                {data.sounds.map((sound) => (
                  <SoundRow
                    key={sound.id}
                    sound={sound}
                    active={sound.id === data.activeId}
                    playing={preview.playing === sound.id}
                    busy={busy}
                    locked={locked}
                    onPlay={() => preview.play(sound)}
                    onStop={preview.stop}
                    onUse={() => use(sound)}
                    onDelete={() => setDoomed(sound)}
                  />
                ))}
              </ul>
            </Panel>
            <UploadForm busy={busy} locked={locked} onUpload={upload} />
          </div>
        )}
      </LoadState>

      <Dialog open={Boolean(doomed)} onOpenChange={closeConfirm}>
        <DialogContent className="max-w-md bg-white p-4">
          <DialogTitle className="text-base">Delete {doomed?.name}?</DialogTitle>
          <p className="text-sm text-slate-600">
            It is taken off the list. To use it again you have to upload it again.
            {doomed && doomed.id === data?.activeId ? ` It is the sound ringing now, so the apps go back to ${DEFAULT_NAME}.` : ""}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeConfirm} disabled={deleting} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm text-neutral-800 hover:bg-neutral-100 disabled:opacity-50">
              Cancel
            </button>
            <button type="button" onClick={remove} disabled={locked} className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              {deleting ? "Deleting" : "Delete"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
