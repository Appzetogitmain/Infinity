import { useState, type FormEvent, type ReactNode } from 'react'
import { ActionError, box, button, Field, useAction } from './look'

/** The cards of Global > Settings > Cancellation Rules. Each module fills its own. */
export const CancelCard = ({ title, note, children }: { title: string; note: string; children: ReactNode }) => (
  <section aria-label={title} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
    <header className="border-b border-slate-100 px-5 py-3">
      <h2 className="text-base font-medium text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500">{note}</p>
    </header>
    {children}
  </section>
)

export type CancelRule = { name: string; label: string; value: string | number; max: number; step?: number; note?: string }

/** A card of numbers with its own Save. `onSave` reads what was typed by the name of the rule. */
export function CancelNumbers({
  title,
  note,
  rules,
  onSave,
}: {
  title: string
  note: string
  rules: CancelRule[]
  onSave: (typed: (name: string) => string) => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setIsSaved(await run(() => onSave((name) => String(data.get(name)))))
  }
  return (
    <CancelCard title={title} note={note}>
      <form onSubmit={(event) => void submit(event)} onChange={() => setIsSaved(false)}>
        <div className="grid items-start gap-4 px-5 py-4 sm:grid-cols-2">
          {rules.map(({ name, label, value, max, step = 1, note }) => (
            <Field key={name} label={label} note={note}>
              <input name={name} type="number" required min={0} max={max} step={step} defaultValue={value} className={box} />
            </Field>
          ))}
        </div>
        <div className="space-y-2 border-t border-slate-100 px-5 py-3">
          <ActionError error={error} />
          <div className="flex items-center justify-end gap-3">
            {isSaved && (
              <span role="status" className="text-sm text-emerald-700">
                Saved.
              </span>
            )}
            <button type="submit" disabled={busy} className={button}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </form>
    </CancelCard>
  )
}
