import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { adminStoreSchema, storeTypes, type AdminStoreDto } from '@shared/contracts/grocery'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Badge, button, control, DataTable, Drawer, Field, inForm, Note, Photo, rupees, smallButton, toBps, toPaise, Two, useAction, words } from './parts'

const fetchStores = () => api('/stores', z.array(adminStoreSchema))

export function StoresPage() {
  const state = useLoad(fetchStores)
  /** A store to edit, or "new". */
  const [open, setOpen] = useState<AdminStoreDto | 'new'>()
  return (
    <LoadState {...state}>
      {(stores) => (
        <>
          <DataTable
            columns={['Photo', 'Store', 'Owner', 'City', 'Products', 'Minimum order', 'Commission', 'Status', 'Action']}
            tools={
              <button type="button" className={button} onClick={() => setOpen('new')}>
                Add store
              </button>
            }
            rows={stores.map((store) => ({
              key: store.id,
              search: `${store.name} ${store.ownerName} ${store.phone} ${store.city}`,
              cells: [
                <Photo src={store.image} />,
                <Two top={store.name} bottom={words(store.storeType)} />,
                <Two top={store.ownerName} bottom={store.phone} />,
                store.city,
                store.productCount,
                rupees(store.minOrderPaise),
                `${inForm(store.commissionBps)}%`,
                <Badge value={!store.isActive ? 'hidden' : store.isAcceptingOrders ? 'on' : 'paused'} />,
                <button type="button" className={smallButton} onClick={() => setOpen(store)}>
                  Edit
                </button>,
              ],
            }))}
          />
          {open && (
            <StoreForm
              store={open === 'new' ? undefined : open}
              onClose={() => setOpen(undefined)}
              onSaved={async () => {
                await state.reload()
                setOpen(undefined)
              }}
            />
          )}
        </>
      )}
    </LoadState>
  )
}

/** Each store's commission rate, changed in the row. */
export function CommissionPage() {
  const state = useLoad(fetchStores)
  const { run, busy, error } = useAction()
  const [savedId, setSavedId] = useState<string>()

  const save = (storeId: string, commissionBps: number) =>
    run(async () => {
      setSavedId(undefined)
      // The store update takes the whole store. It is read again first, so a change made elsewhere since this page opened is kept.
      const store = (await fetchStores()).find((s) => s.id === storeId)
      if (!store) throw new Error('This store no longer exists.')
      // The server keeps only the fields of a store it knows, so the extra ones of the list are dropped there.
      await api(`/stores/${storeId}`, adminStoreSchema, { method: 'PUT', body: { ...store, commissionBps } })
      await state.reload()
      setSavedId(storeId)
    })

  return (
    <LoadState {...state}>
      {(stores) => (
        <>
          <Note>Charged on the item amount of an order, without GST and fees. A change applies to new orders only.</Note>
          <ActionError error={error} />
          <DataTable
            columns={['Store', 'Owner', 'City', 'Status', 'Commission (%)']}
            rows={stores.map((store) => ({
              key: store.id,
              search: `${store.name} ${store.ownerName} ${store.phone} ${store.city}`,
              cells: [
                <Two top={store.name} bottom={words(store.storeType)} />,
                <Two top={store.ownerName} bottom={store.phone} />,
                store.city,
                <Badge value={!store.isActive ? 'hidden' : store.isAcceptingOrders ? 'on' : 'paused'} />,
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void save(store.id, toBps(String(new FormData(e.currentTarget).get('percent'))))
                  }}
                >
                  <input
                    name="percent"
                    type="number"
                    min={0}
                    max={100}
                    step={0.01}
                    required
                    aria-label={`Commission of ${store.name}`}
                    defaultValue={inForm(store.commissionBps)}
                    className={`${control} h-8 w-24`}
                  />
                  <button type="submit" disabled={busy} className={smallButton}>
                    Save
                  </button>
                  {savedId === store.id && <span className="text-xs text-emerald-700">Saved</span>}
                </form>,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}

function StoreForm({ store, onClose, onSaved }: { store?: AdminStoreDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '')
    const body = {
      ...Object.fromEntries(
        ['name', 'storeType', 'ownerName', 'phone', 'addressLine', 'area', 'city', 'state', 'pincode', 'image', 'openTime', 'closeTime'].map(
          (name) => [name, text(name)]
        )
      ),
      location: { latitude: Number(text('latitude')), longitude: Number(text('longitude')) },
      deliveryMinutes: Number(text('deliveryMinutes')),
      minOrderPaise: toPaise(text('minOrder') || '0'),
      serviceRadiusKm: text('radius') ? Number(text('radius')) : null,
      commissionBps: toPaise(text('commission') || '0'),
      isAcceptingOrders: data.has('isAcceptingOrders'),
      isActive: data.has('isActive'),
    }
    void run(async () => {
      await api(`/stores${store ? `/${store.id}` : ''}`, adminStoreSchema, { method: store ? 'PUT' : 'POST', body })
      await onSaved()
    })
  }

  const input = (label: string, name: string, value: string | number = '', props: React.InputHTMLAttributes<HTMLInputElement> = {}, note?: string) => (
    <Field label={label} note={note}>
      <input name={name} defaultValue={value} className={control} {...props} />
    </Field>
  )
  const check = (label: string, name: string, on: boolean) => (
    <label className="flex items-center gap-2 font-medium">
      <input name={name} type="checkbox" defaultChecked={on} /> {label}
    </label>
  )
  const degrees = { type: 'number', step: 'any', required: true }

  return (
    <Drawer title={store ? `Edit ${store.name}` : 'Add store'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {input('Store name', 'name', store?.name, { required: true })}
        <Field label="Type">
          <select name="storeType" defaultValue={store?.storeType ?? 'grocery'} className={control}>
            {storeTypes.map((type) => (
              <option key={type} value={type}>
                {words(type)}
              </option>
            ))}
          </select>
        </Field>
        {input('Owner name', 'ownerName', store?.ownerName, { required: true })}
        {input('Phone', 'phone', store?.phone, { required: true, inputMode: 'numeric', maxLength: 10 })}
        <div className="sm:col-span-2">{input('Address', 'addressLine', store?.addressLine, { required: true })}</div>
        {input('Area', 'area', store?.area)}
        {input('City', 'city', store?.city, { required: true })}
        {input('State', 'state', store?.state, { required: true })}
        {input('Pincode', 'pincode', store?.pincode, { required: true, inputMode: 'numeric', maxLength: 6 })}
        {input('Latitude', 'latitude', store?.location.latitude, degrees, 'In Google Maps, right-click the shop to copy both')}
        {input('Longitude', 'longitude', store?.location.longitude, degrees)}
        <div className="sm:col-span-2">
          {input('Photo link (optional)', 'image', store?.image, { type: 'url', placeholder: 'https://' })}
        </div>
        {input('Opens at', 'openTime', store?.openTime, { type: 'time' }, 'Leave both empty for always open')}
        {input('Closes at', 'closeTime', store?.closeTime, { type: 'time' })}
        {input('Delivery time to show (minutes)', 'deliveryMinutes', store?.deliveryMinutes ?? 30, { type: 'number', min: 5, max: 180, required: true })}
        {input('Minimum order (₹)', 'minOrder', store ? inForm(store.minOrderPaise) : 0, { type: 'number', min: 0, step: 0.01 })}
        {input('Delivers up to (km)', 'radius', store?.serviceRadiusKm ?? '', { type: 'number', min: 1, max: 100, step: 0.1 }, "Empty: the limit in Fees & Settings")}
        {input('Commission (%)', 'commission', store ? inForm(store.commissionBps) : 0, { type: 'number', min: 0, max: 100, step: 0.01 })}
        {check('Taking orders', 'isAcceptingOrders', store?.isAcceptingOrders ?? true)}
        {check('Shown to customers', 'isActive', store?.isActive ?? true)}
        <div className="space-y-3 sm:col-span-2">
          <ActionError error={error} />
          <button type="submit" disabled={busy} className={button}>
            Save
          </button>
        </div>
      </form>
    </Drawer>
  )
}
