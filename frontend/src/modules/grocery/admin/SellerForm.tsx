import { useState } from 'react'
import { adminStoreSchema, storeTypes, type StoreInput } from '@shared/contracts/grocery'
import type { AdminSellerDto } from '@shared/contracts/grocery/sellers'
import { ActionError, box, Field, ImageField, Switch, useAction, Window } from '../../../admin/look'
import { api, inForm, toBps, toPaise, words } from './parts'

const textOf = (seller?: AdminSellerDto) => ({
  name: seller?.name ?? '',
  storeType: seller?.storeType ?? ('grocery' as StoreInput['storeType']),
  ownerName: seller?.ownerName ?? '',
  phone: seller?.phone ?? '',
  addressLine: seller?.addressLine ?? '',
  area: seller?.area ?? '',
  city: seller?.city ?? '',
  state: seller?.state ?? '',
  pincode: seller?.pincode ?? '',
  image: seller?.image ?? '',
  openTime: seller?.openTime ?? '',
  closeTime: seller?.closeTime ?? '',
})
const numbersOf = (seller?: AdminSellerDto) => ({
  latitude: String(seller?.location.latitude ?? ''),
  longitude: String(seller?.location.longitude ?? ''),
  minutes: String(seller?.deliveryMinutes ?? 30),
  minOrder: inForm(seller?.minOrderPaise ?? 0),
  radius: String(seller?.serviceRadiusKm ?? ''),
  commission: inForm(seller?.commissionBps ?? 0),
})

/** Adds a seller, who is approved at once, or changes one. */
export function SellerForm({ seller, onClose, onSaved }: { seller?: AdminSellerDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [text, setText] = useState(() => textOf(seller))
  const [numbers, setNumbers] = useState(() => numbersOf(seller))
  const [isAcceptingOrders, setAccepting] = useState(seller?.isAcceptingOrders ?? true)
  const [isActive, setActive] = useState(seller?.isActive ?? true)
  const canShow = !seller || seller.approvalStatus === 'approved'

  const save = async () => {
    const body: StoreInput = {
      ...text,
      location: { latitude: Number(numbers.latitude), longitude: Number(numbers.longitude) },
      deliveryMinutes: Number(numbers.minutes),
      minOrderPaise: toPaise(numbers.minOrder || '0'),
      serviceRadiusKm: numbers.radius ? Number(numbers.radius) : null,
      commissionBps: toBps(numbers.commission || '0'),
      isAcceptingOrders,
      isActive,
    }
    const isSaved = await run(async () => {
      await api(seller ? `/stores/${seller.id}` : '/stores', adminStoreSchema, { method: seller ? 'PUT' : 'POST', body })
      await onSaved()
    })
    if (isSaved) onClose()
  }

  const input = (label: string, name: Exclude<keyof typeof text, 'storeType'>, props: React.InputHTMLAttributes<HTMLInputElement> = {}, note?: string) => (
    <Field label={label} note={note}>
      <input value={text[name]} onChange={(e) => setText({ ...text, [name]: e.target.value })} className={box} {...props} />
    </Field>
  )
  const number = (label: string, name: keyof typeof numbers, props: React.InputHTMLAttributes<HTMLInputElement> = {}, note?: string) => (
    <Field label={label} note={note}>
      <input type="number" value={numbers[name]} onChange={(e) => setNumbers({ ...numbers, [name]: e.target.value })} className={box} {...props} />
    </Field>
  )

  return (
    <Window title={seller ? 'Edit Seller' : 'Add Seller'} note={seller?.name} wide onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save Changes'} isBlocked={busy}>
      <ImageField label="Seller photo" folder="grocery/stores" value={text.image} onChange={(image) => setText({ ...text, image })} />
      <div className="grid gap-4 sm:grid-cols-2">
        {input('Seller name', 'name', { required: true, minLength: 2, maxLength: 120 })}
        <Field label="Shop type">
          <select value={text.storeType} onChange={(e) => setText({ ...text, storeType: e.target.value as StoreInput['storeType'] })} className={box}>
            {storeTypes.map((type) => (
              <option key={type} value={type}>
                {words(type)}
              </option>
            ))}
          </select>
        </Field>
        {input('Owner name', 'ownerName', { required: true, minLength: 2, maxLength: 80 })}
        {input('Owner phone', 'phone', { required: true, inputMode: 'numeric', maxLength: 10 })}
        <div className="sm:col-span-2">{input('Address', 'addressLine', { required: true, maxLength: 200 })}</div>
        {input('Area', 'area', { maxLength: 100 })}
        {input('City', 'city', { required: true, maxLength: 80 })}
        {input('State', 'state', { required: true, maxLength: 80 })}
        {input('Pincode', 'pincode', { required: true, inputMode: 'numeric', maxLength: 6 })}
        {number('Latitude', 'latitude', { required: true, step: 'any' }, 'In Google Maps, right-click the shop to copy both.')}
        {number('Longitude', 'longitude', { required: true, step: 'any' })}
        {input('Opening time', 'openTime', { type: 'time' }, 'Leave both empty for always open.')}
        {input('Closing time', 'closeTime', { type: 'time' })}
        {number('Estimated delivery time (minutes)', 'minutes', { required: true, min: 5, max: 180 })}
        {number('Minimum order (₹)', 'minOrder', { min: 0, step: 0.01 })}
        {number('Delivers up to (km)', 'radius', { min: 1, max: 100, step: 0.1 }, 'Empty: the limit in Platform Rates & Fees.')}
        {number('Commission (%)', 'commission', { min: 0, max: 100, step: 0.01 })}
      </div>
      {canShow ? (
        <div className="flex flex-wrap gap-6 font-medium text-slate-700">
          <span className="flex items-center gap-3">
            <Switch on={isAcceptingOrders} label="Taking orders" onChange={setAccepting} /> Taking orders
          </span>
          <span className="flex items-center gap-3">
            <Switch on={isActive} label="Shown to customers" onChange={setActive} /> Shown to customers
          </span>
        </div>
      ) : (
        <p className="text-slate-500">This seller is not approved, so customers do not see it.</p>
      )}
      <ActionError error={error} />
    </Window>
  )
}
