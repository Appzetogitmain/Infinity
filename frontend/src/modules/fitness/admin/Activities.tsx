import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil } from 'lucide-react'
import { activitiesSchema, type Activity } from '@shared/contracts/fitness'
import { ActionError, box, Cell, Field, IconButton, ImageField, Switch, TableCard, Thumb, Toolbar, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './parts'

const fetchActivities = () => api('/activities', activitiesSchema)

/** The tiles under "Explore activities" in the Customer app: name, pictures, order and whether they show. */
export function ActivitiesPage() {
  const state = useLoad(fetchActivities)
  const { run, busy, error } = useAction()
  const [editing, setEditing] = useState<Activity>()
  const save = (list: Activity[]) => run(async () => state.setData(await api('/activities', activitiesSchema, { method: 'PUT', body: list })))
  return (
    <LoadState {...state}>
      {(list) => {
        const change = (next: Activity) => save(list.map((one) => (one.id === next.id ? next : one)))
        const move = (at: number, by: 1 | -1) => {
          const next = [...list]
          next.splice(at + by, 0, ...next.splice(at, 1))
          void save(next)
        }
        return (
          <div className="space-y-6">
            <Toolbar note="The tiles under “Explore activities” in the Customer app. New kinds of activities need a change in the app." />
            <ActionError error={error} />
            <TableCard columns={['Activity', 'Photo', 'Banner', 'Order', 'Visible', { label: 'Action', className: 'text-right' }]}>
              {list.map((one, i) => (
                <tr key={one.id} className="hover:bg-slate-50/80">
                  <Cell>
                    <div className="flex items-center gap-3">
                      <Thumb src={one.image} name={one.name} />
                      <span className="font-semibold text-slate-900">{one.name}</span>
                    </div>
                  </Cell>
                  <Cell>
                    <Thumb src={one.photo} name={one.name} />
                  </Cell>
                  <Cell>
                    <Thumb src={one.banner} name={one.name} className="h-11 w-28" />
                  </Cell>
                  <Cell>
                    <div className="flex gap-1">
                      <IconButton icon={ArrowUp} label={`Move ${one.name} up`} disabled={busy || i === 0} onClick={() => move(i, -1)} />
                      <IconButton icon={ArrowDown} label={`Move ${one.name} down`} disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} />
                    </div>
                  </Cell>
                  <Cell>
                    <Switch on={one.isActive} label={`${one.name} is visible`} disabled={busy} onChange={(isActive) => void change({ ...one, isActive })} />
                  </Cell>
                  <Cell className="text-right">
                    <IconButton icon={Pencil} label={`Edit ${one.name}`} onClick={() => setEditing(one)} />
                  </Cell>
                </tr>
              ))}
            </TableCard>
            {editing && <ActivityWindow activity={editing} onClose={() => setEditing(undefined)} onSave={change} busy={busy} error={error} />}
          </div>
        )
      }}
    </LoadState>
  )
}

function ActivityWindow({ activity, busy, error, onClose, onSave }: {
  activity: Activity
  busy: boolean
  error?: string
  onClose: () => void
  onSave: (next: Activity) => Promise<boolean>
}) {
  const [next, setNext] = useState(activity)
  const save = async () => {
    if (await onSave({ ...next, name: next.name.trim() })) onClose()
  }
  return (
    <Window title={`Edit ${activity.name}`} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy || next.name.trim().length < 2}>
      <Field label="Name">
        <input required maxLength={24} value={next.name} onChange={(e) => setNext({ ...next, name: e.target.value })} className={box} />
      </Field>
      <ImageField label="Tile" folder="fitness/activities" value={next.image} onChange={(image) => setNext((now) => ({ ...now, image }))} note="About 480 x 416, on a light background." />
      <ImageField label="Photo" folder="fitness/activities" value={next.photo} onChange={(photo) => setNext((now) => ({ ...now, photo }))} note="About 520 x 480. Shown beside every class of this kind." />
      <ImageField wide label="Banner" folder="fitness/activities" value={next.banner} onChange={(banner) => setNext((now) => ({ ...now, banner }))} note="About 1080 x 402. Keep the left half dark and empty: the words of the next class stand there." />
      <ActionError error={error} />
    </Window>
  )
}
