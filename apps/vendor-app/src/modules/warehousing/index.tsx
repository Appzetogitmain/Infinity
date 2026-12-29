import { useCallback, useState } from 'react'
import { boardSchema, can, meSchema, roleNames, warehouseInputSchema, warehouseSchema } from '@shared/contracts/warehousing'
import type { BoardDto, MeDto, Permission, WarehouseDto } from '@shared/contracts/warehousing'
import { ArrowLeftRight, Boxes, House, LogOut, Menu, PackageOpen, Pencil, Plus, ScanBarcode, Truck, Undo2, Warehouse } from 'lucide-react-native'
import { z } from 'zod'
import { api } from '../../api'
import type { PartnerModuleProps } from '../../partners'
import { Box, Button, Choices, Failed, Fill, Heading, Input, Link, Loading, MenuRow, Page, Row, Strong, Tabs, Text, Toasts, useSay } from '../../ui'
import { useLoad } from '../../useLoad'
import { ArrivalPage, Arrivals } from './Arrivals'
import { Dispatch, LoadPage } from './Dispatch'
import { pathOf, useAct, useBack } from './parts'
import type { WarehouseProps } from './parts'
import { PackPage, Picking, PickPage } from './Picking'
import { ScansProvider, useScanQueue, useScans } from './scans'
import { PutBackPage, StockPage } from './Stock'

const fetchMe = () => api('/warehousing/partner/me', meSchema)
const WEB = 'infinitysuperapp.com/vendor'

/** Warehousing (M09) for the people of a warehouse: receive, put away, pick, pack and hand over. Sellers and the office use the web panel. */
export function WarehousePartner(props: PartnerModuleProps) {
  return <Toasts><WithScans {...props} /></Toasts>
}
function WithScans(props: PartnerModuleProps) {
  return <ScansProvider value={useScanQueue()}><Start {...props} /></ScansProvider>
}

/** Finds the warehouses and shows what fits: an invitation, the form, the answer of the admin, or the work. */
function Start(props: PartnerModuleProps) {
  const { data: me, error, reload } = useLoad(fetchMe, 60_000, 'warehousing-me')
  const [chosen, setChosen] = useState<string>()
  const [form, setForm] = useState<'add' | 'edit'>()
  if (!me) return <Page onBack={props.onServices} title="Warehousing">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  const warehouse = me.warehouses.find(({ id }) => id === chosen) ?? me.warehouses[0]
  if (form) return <WarehouseForm onBack={() => setForm(undefined)} onDone={async (id) => { await reload(); setChosen(id); setForm(undefined) }} props={props} warehouse={form === 'edit' ? warehouse : undefined} />
  if (!warehouse) return <Welcome me={me} onAdd={() => setForm('add')} onChanged={reload} props={props} />
  return <Building key={warehouse.id} me={me} onAdd={() => setForm('add')} onChoose={setChosen} onEdit={() => setForm('edit')} props={props} reload={reload} warehouse={warehouse} />
}

/** Someone at another warehouse asks this person to join. */
function Invites({ me, onChanged }: { me: MeDto; onChanged: () => Promise<unknown> }) {
  const { act, busy } = useAct()
  const accept = (id: string) => void act(async () => {
    await api(`/warehousing/partner/invites/${id}/accept`, z.unknown(), { body: {}, method: 'POST' })
    await onChanged()
  })
  return me.invites.map((invite) => (
    <Box key={invite.id}>
      <Strong>{`${invite.warehouseName} invites you`}</Strong>
      <Text tone="muted">{`As ${roleNames[invite.role].toLowerCase()}`}</Text>
      <Button busy={busy} label="Accept" onPress={() => accept(invite.id)} />
    </Box>
  ))
}

function Welcome({ me, props, onAdd, onChanged }: { me: MeDto; props: PartnerModuleProps; onAdd: () => void; onChanged: () => Promise<unknown> }) {
  useBack(props.onServices)
  return (
    <Page onBack={props.onServices} onRefresh={onChanged} title="Warehousing">
      <Invites me={me} onChanged={onChanged} />
      <Box>
        <Strong>Run a warehouse</Strong>
        <Text tone="muted">Add your building. After our approval sellers can rent space, and your team works with this app.</Text>
        <Button icon={Plus} label="Add my warehouse" onPress={onAdd} tone={me.invites.length ? 'soft' : 'primary'} />
      </Box>
      <Box>
        <Strong>Store and ship your goods</Strong>
        <Text tone="muted">{`Find space, send products and import orders on a computer: open ${WEB} and log in with this phone number.`}</Text>
      </Box>
    </Page>
  )
}

const fields = [['name', 'Name of the warehouse'], ['contactName', 'Contact person'], ['phone', 'Contact phone'], ['addressLine', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code'], ['about', 'About it (optional)']] as const
function WarehouseForm({ warehouse, props: { user, prefill }, onBack, onDone }: { warehouse?: WarehouseDto | undefined; props: PartnerModuleProps; onBack: () => void; onDone: (id: string) => Promise<unknown> }) {
  useBack(onBack)
  const { act, busy } = useAct()
  const [values, setValues] = useState<Record<string, string>>(() => {
    if (warehouse) return Object.fromEntries(fields.map(([name]) => [name, warehouse[name]]))
    return { about: '', addressLine: prefill?.addressLine ?? '', city: prefill?.city ?? '', contactName: prefill?.ownerName ?? user.name, name: prefill?.businessName ?? '', phone: user.phone, pincode: prefill?.pincode ?? '', state: prefill?.state ?? '' }
  })
  const [problems, setProblems] = useState<Record<string, string>>({})
  const save = () => {
    const checked = warehouseInputSchema.safeParse(values)
    if (!checked.success) return setProblems(Object.fromEntries(checked.error.issues.map(({ path, message }) => [String(path[0]), message]).reverse()))
    setProblems({})
    void act(async () => {
      const { id } = await api(warehouse ? pathOf(warehouse) : '/warehousing/partner/warehouses', warehouseSchema, { body: checked.data, method: warehouse ? 'PUT' : 'POST' })
      await onDone(id)
    })
  }
  return (
    <Page onBack={onBack} title={warehouse ? 'Warehouse details' : 'Add your warehouse'}>
      <Box>
        {fields.map(([name, label]) => <Input error={problems[name]} key={name} keyboardType={name === 'phone' || name === 'pincode' ? 'number-pad' : 'default'} label={label} multiline={name === 'about'} onChangeText={(text) => setValues((now) => ({ ...now, [name]: text }))} value={values[name] ?? ''} />)}
      </Box>
      <Button busy={busy} label={warehouse ? 'Save' : 'Send for approval'} onPress={save} />
    </Page>
  )
}

const allTabs = [['home', 'Home', House, 'view'], ['arrivals', 'Arrivals', PackageOpen, 'floor'], ['picking', 'Pick', ScanBarcode, 'floor'], ['dispatch', 'Dispatch', Truck, 'dispatch'], ['more', 'More', Menu, 'view']] as const
type Tab = (typeof allTabs)[number][0]
type Over = { name: 'arrival' | 'pick' | 'pack' | 'load'; id: string } | { name: 'stock' | 'putBack' }

function Building({ warehouse, me, props, reload, onChoose, onAdd, onEdit }: WarehouseProps & { me: MeDto; props: PartnerModuleProps; reload: () => Promise<unknown>; onChoose: (id: string) => void; onAdd: () => void; onEdit: () => void }) {
  const say = useSay()
  const { queue } = useScans()
  const [tab, setTab] = useState<Tab>('home')
  const [over, setOver] = useState<Over>()
  const close = useCallback(() => setOver(undefined), [])
  const goHome = useCallback(() => setTab('home'), [])
  useBack(over ? undefined : tab === 'home' ? props.onServices : goHome)

  if (over) {
    switch (over.name) {
      case 'arrival': return <ArrivalPage id={over.id} onBack={close} warehouse={warehouse} />
      case 'pick': return <PickPage id={over.id} onBack={close} onPack={(id) => setOver({ id, name: 'pack' })} warehouse={warehouse} />
      case 'pack': return <PackPage id={over.id} key={over.id} onBack={close} warehouse={warehouse} />
      case 'load': return <LoadPage id={over.id} onBack={close} warehouse={warehouse} />
      case 'stock': return <StockPage onBack={close} warehouse={warehouse} />
      case 'putBack': return <PutBackPage onBack={close} warehouse={warehouse} />
    }
  }
  const isApproved = warehouse.approvalStatus === 'approved'
  const mayOwn = can(warehouse.role, 'own')
  const tabs = allTabs.filter(([, , , needs]) => can(warehouse.role, needs)).map(([id, label, icon]) => [id, label, icon] as const)
  // Leaving clears what is saved on the phone, and with it scans that were not sent.
  const logOut = () => (queue.length ? say(`${queue.length} scans are not sent yet. Connect to the internet first.`) : props.onLogout())
  const more = (
    <>
      {me.warehouses.length > 1 && <Choices label="Warehouse" onPress={onChoose} options={me.warehouses.map(({ id, name }) => [id, name] as const)} value={warehouse.id} />}
      {isApproved && <MenuRow icon={Boxes} onPress={() => setOver({ name: 'stock' })} sub="Find, move, correct and count" title="Stock and counts" />}
      {isApproved && can(warehouse.role, 'floor') && <MenuRow icon={Undo2} onPress={() => setOver({ name: 'putBack' })} sub="Cancelled orders and returns" title="Put back" />}
      {mayOwn && <MenuRow icon={Pencil} onPress={onEdit} title="Warehouse details" />}
      <MenuRow icon={Plus} onPress={onAdd} title="Add a warehouse" />
      <MenuRow icon={ArrowLeftRight} onPress={props.onServices} title="My services" />
      <MenuRow danger icon={LogOut} onPress={logOut} sub={`+91 ${props.user.phone}`} title="Log out" />
      {can(warehouse.role, 'manage') && <Text tone="muted">{`Zones, bins, labels, staff, quotes and contracts are on the web: ${WEB}`}</Text>}
    </>
  )
  if (!isApproved) {
    const isRejected = warehouse.approvalStatus === 'rejected'
    return (
      <Page onBack={props.onServices} onRefresh={reload} title={warehouse.name}>
        <Box alert={isRejected}>
          <Strong>{isRejected ? 'Please correct your details' : 'We are checking your warehouse'}</Strong>
          <Text tone={isRejected ? 'danger' : 'muted'}>{isRejected ? warehouse.rejectionReason : `Sellers find it once an admin approves it. You can add zones, bins and staff now at ${WEB}.`}</Text>
          <Button label="Check again" onPress={() => void reload()} tone="soft" />
        </Box>
        <Invites me={me} onChanged={reload} />
        {more}
      </Page>
    )
  }
  return (
    <Page key={tab} tabs={<Tabs onChange={setTab} tabs={tabs} value={tab} />} title={tab === 'home' ? warehouse.name : tabs.find(([id]) => id === tab)![1]}>
      {queue.length > 0 && <Box alert><Strong>{`${queue.length} scans wait for the internet`}</Strong><Text tone="muted">They are kept on this phone and sent by themselves.</Text></Box>}
      {tab === 'home' && <Invites me={me} onChanged={reload} />}
      {tab === 'home' && <Home onGo={(next) => (next === 'stock' || next === 'putBack' ? setOver({ name: next }) : setTab(next))} onWeb={() => say(`Open ${WEB} on a computer for this.`, 'success')} warehouse={warehouse} />}
      {tab === 'arrivals' && <Arrivals onOpen={(id) => setOver({ id, name: 'arrival' })} warehouse={warehouse} />}
      {tab === 'picking' && <Picking onList={(id) => setOver({ id, name: 'pick' })} onPack={(id) => setOver({ id, name: 'pack' })} warehouse={warehouse} />}
      {tab === 'dispatch' && <Dispatch onOpen={(id) => setOver({ id, name: 'load' })} warehouse={warehouse} />}
      {tab === 'more' && more}
    </Page>
  )
}

type Target = Exclude<Tab, 'home' | 'more'> | 'stock' | 'putBack'
const jobs: [keyof BoardDto, label: string, needs: Permission, to: Target | undefined][] = [
  ['arrivals', 'Arrivals to count', 'floor', 'arrivals'], ['toPutAway', 'Arrivals to put away', 'floor', 'arrivals'], ['toPick', 'Orders to pick', 'floor', 'picking'], ['toPack', 'Orders being picked', 'floor', 'picking'],
  ['toDispatch', 'Orders to hand over', 'dispatch', 'dispatch'], ['toPutBack', 'Orders to put back', 'floor', 'putBack'], ['toCount', 'Bins to count', 'floor', 'stock'], ['enquiries', 'Enquiries to answer', 'manage', undefined], ['onHold', 'Orders on hold', 'manage', undefined],
]
/** What waits, for the role of this person. */
function Home({ warehouse, onGo, onWeb }: WarehouseProps & { onGo: (to: Target) => void; onWeb: () => void }) {
  const path = pathOf(warehouse)
  const { data, error, reload } = useLoad(useCallback(() => api(`${path}/board`, boardSchema), [path]), 20_000)
  if (!data) return error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
  const mine = jobs.filter(([, , needs]) => can(warehouse.role, needs))
  const waiting = mine.filter(([key]) => data[key] > 0)
  return (
    <>
      <Row><Fill><Heading>{waiting.length ? 'To do now' : 'Nothing waits'}</Heading></Fill><Link label="Refresh" onPress={() => void reload()} /></Row>
      {waiting.map(([key, label, , to]) => <MenuRow icon={Warehouse} key={key} onPress={() => (to ? onGo(to) : onWeb())} sub={`${data[key]} waiting`} title={label} />)}
      {!waiting.length && <Text tone="muted">New arrivals and orders show up here by themselves.</Text>}
    </>
  )
}
