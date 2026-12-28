import { useCallback, useState } from 'react'
import { courseInputSchema, courseSchema, planInputSchema, planKinds, planSchema, productInputSchema, productSchema, shopSchema } from '@shared/contracts/beauty'
import type { CourseDto, PlanDto, ProductDto, ServiceDto } from '@shared/contracts/beauty'
import { ApiRequestError } from '@shared/contracts/http'
import { GraduationCap, PackageOpen, ShoppingBag } from 'lucide-react-native'
import type { z } from 'zod'
import { api } from '../../api'
import { Box, Card, Choices, Empty, Failed, Fill, Input, Link, Loading, Page, Row, Segment, Strong, Tag, Text, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { salonPath } from './data'
import { AddButton, List, ListRow, SaveBar } from './look'
import { inForm, maskDate, plural, rupees, showDay, toBps, toCount, toPaise } from './model'
import { problemsIn, reasonOf, ToggleRow, useBack, useToday } from './parts'
import { Photos, usePhotos } from './Photos'

const tabs = [['products', 'Products'], ['plans', 'Packages'], ['courses', 'Courses']] as const
const adds = { courses: ['Add course', 'course'], plans: ['Add package', 'plan'], products: ['Add product', 'product'] } as const
type Open = { name: 'plan'; row?: PlanDto } | { name: 'product'; row?: ProductDto } | { name: 'course'; row?: CourseDto }
const kindNames = { membership: 'Membership', package: 'Package' } as const

/** What the salon sells besides visits. */
export function ShopPage({ salonId, services, onBack }: { salonId: string; services: readonly ServiceDto[]; onBack: () => void }) {
  const load = useCallback(() => api(`${salonPath(salonId)}/shop`, shopSchema), [salonId])
  const { data, error, reload } = useLoad(load)
  const [tab, setTab] = useState<(typeof tabs)[number][0]>('products')
  const [open, setOpen] = useState<Open>()
  const today = useToday()
  const close = useCallback(() => setOpen(undefined), [])
  useBack(open ? close : undefined)

  if (open) {
    const form = { base: salonPath(salonId), onBack: close, onDone: async () => { await reload(); close() } }
    if (open.name === 'plan') return <PlanForm {...form} row={open.row} services={services} />
    if (open.name === 'product') return <ProductForm {...form} row={open.row} />
    return <CourseForm {...form} row={open.row} />
  }
  const canAdd = data && (tab !== 'plans' || services.some(({ isActive }) => isActive))
  return (
    <Page
      float={canAdd ? <AddButton label={adds[tab][0]} onPress={() => setOpen({ name: adds[tab][1] } as Open)} /> : undefined}
      onBack={onBack}
      onRefresh={reload}
      title="My shop"
    >
      <Segment onChange={setTab} options={tabs.map(([id, label]) => [id, label, data?.[id].length] as const)} value={tab} />
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data && tab === 'plans' && (data.plans.length ? (
        <List>
          {data.plans.map((row) => (
            <ListRow end={rupees(row.pricePaise)} icon={PackageOpen} image={row.image} isOff={!row.isActive} key={row.id} note={row.description} onPress={() => setOpen({ name: 'plan', row })} sub={`${kindNames[row.kind]}, ${plural(row.validDays, 'day')}`} tag={!row.isActive && <Tag label="Off" />} title={row.name} />
          ))}
        </List>
      ) : <Empty icon={PackageOpen}>{canAdd ? 'Customers pay once and come several times.' : 'First add the services that a package can contain.'}</Empty>)}
      {data && tab === 'products' && (data.products.length ? (
        <List>
          {data.products.map((row) => (
            <ListRow
              end={rupees(row.pricePaise)}
              icon={ShoppingBag}
              image={row.image}
              isOff={!row.isActive}
              key={row.id}
              note={row.description || 'No description yet'}
              onPress={() => setOpen({ name: 'product', row })}
              sub={[row.brand, row.size].filter(Boolean).join(', ')}
              tag={!row.isActive ? <Tag label="Off" /> : row.stock ? <Tag label={`${row.stock} left`} tone={row.stock <= LOW ? 'warning' : 'neutral'} /> : <Tag label="Sold out" tone="danger" />}
              title={row.name}
            />
          ))}
        </List>
      ) : <Empty icon={ShoppingBag}>Customers order products here and collect them at your salon.</Empty>)}
      {data && tab === 'courses' && (data.courses.length ? (
        <List>
          {data.courses.map((row) => (
            <ListRow end={row.pricePaise ? rupees(row.pricePaise) : 'Free'} icon={GraduationCap} image={row.image} isOff={!row.isActive} key={row.id} note={row.description} onPress={() => setOpen({ name: 'course', row })} sub={`Starts ${showDay(row.startDate, today)}, ${row.seats - row.seatsLeft} of ${row.seats} seats booked`} tag={!row.isActive && <Tag label="Off" />} title={row.name} />
          ))}
        </List>
      ) : <Empty icon={GraduationCap}>Teach makeup, hair or nails, and sell seats here.</Empty>)}
    </Page>
  )
}
/** So many or fewer are marked, so the salon can order new ones in time. */
const LOW = 5

type FormProps<Row> = { base: string; row: Row | undefined; onBack: () => void; onDone: () => Promise<void> }

/** The typed texts, what is wrong with them, and saving. */
function useForm<Name extends string>(first: Record<Name, string>, { base, row, onDone }: FormProps<{ id: string; image: string }>) {
  const say = useSay()
  const [busy, run] = useBusy()
  const [texts, setTexts] = useState(first)
  const photo = usePhotos([row?.image ?? ''])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const type = (name: Name) => ({ onChangeText: (text: string) => setTexts((now) => ({ ...now, [name]: text })), value: texts[name] })
  const save = (path: string, input: z.ZodType, answer: z.ZodType, values: object) =>
    void run(async () => {
      const checked = input.safeParse({ ...values, image: photo.list[0] ?? '' })
      if (!checked.success) return setErrors({ ...problemsIn(checked.error), all: 'Please correct the fields above.' })
      setErrors({})
      try {
        await api(row ? `${base}/${path}/${row.id}` : `${base}/${path}`, answer, { body: checked.data as object, method: row ? 'PUT' : 'POST' })
        await onDone()
        say('Saved.', 'success')
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: reasonOf(e) })
      }
    })
  return { busy, errors, photo, save, texts, type }
}
type Form = ReturnType<typeof useForm<'name' | 'description'>>
type Texts = Pick<Form, 'errors'> & { type: (name: 'name' | 'description') => { onChangeText: (text: string) => void; value: string } }

const NameFields = ({ errors, type, example }: Texts & { example: string }) => (
  <>
    <Input error={errors.name} label="Name" maxLength={80} placeholder={example} {...type('name')} />
    <Input error={errors.description} label="Description customers see (optional)" maxLength={1000} multiline placeholder="What is it, and who is it for?" {...type('description')} />
  </>
)
/** The photo, and whether it is sold. */
function EndFields({ errors, isActive, onActive, photo }: Pick<Form, 'errors' | 'photo'> & { isActive: boolean; onActive: (on: boolean) => void }) {
  return (
    <>
      <Photos error={errors.image && 'Please add this photo again.'} label="Photo (optional)" photos={photo} />
      <Box><ToggleRow note="Off: nobody can buy it. What was sold stays valid." onChange={onActive} title="On sale" value={isActive} /></Box>
    </>
  )
}
const commonOf = (row?: { name: string; description: string }) => ({ description: row?.description ?? '', name: row?.name ?? '' })
const priceError = (errors: Record<string, string>) => errors.pricePaise && 'Enter a price of at least ₹1.'

type Session = { serviceId: string; optionId: string; count: string }

function PlanForm({ services, ...props }: FormProps<PlanDto> & { services: readonly ServiceDto[] }) {
  const { row, onBack } = props
  const { busy, errors, photo, save, texts, type } = useForm(
    { ...commonOf(row), days: String(row?.validDays ?? 90), discount: String((row?.discountBps ?? 0) / 100), price: row ? inForm(row.pricePaise) : '' }, props
  )
  const [kind, setKind] = useState(row?.kind ?? 'package')
  const [isActive, setActive] = useState(row?.isActive ?? true)
  const [sessions, setSessions] = useState<Session[]>(() => row?.sessions.map(({ serviceId, optionId, count }) => ({ count: String(count), optionId, serviceId })) ?? [])
  const offered = services.filter((service) => service.isActive)
  const choices = offered.flatMap(({ id, name, options }) => options.map((option) => [`${id} ${option.id}`, `${name} · ${option.label}`] as const))
  const nameOf = (key: string) => choices.find(([one]) => one === key)?.[1] ?? 'A service that is no longer offered'
  const keyOf = ({ serviceId, optionId }: Session) => `${serviceId} ${optionId}`
  const left = choices.filter(([key]) => !sessions.some((session) => keyOf(session) === key))
  const worthPaise = sessions.reduce((sum, { serviceId, optionId, count }) => {
    const option = services.find(({ id }) => id === serviceId)?.options.find(({ id }) => id === optionId)
    return sum + (option?.pricePaise ?? 0) * (toCount(count) || 0)
  }, 0)
  const add = (key: string) => {
    const [serviceId = '', optionId = ''] = key.split(' ')
    setSessions([...sessions, { count: '1', optionId, serviceId }])
  }
  const send = () =>
    save('plans', planInputSchema, planSchema, {
      description: texts.description, isActive, kind, name: texts.name,
      discountBps: kind === 'membership' ? toBps(texts.discount) : 0,
      pricePaise: toPaise(texts.price) ?? NaN,
      sessions: sessions.map(({ count, ...session }) => ({ ...session, count: toCount(count) })),
      validDays: toCount(texts.days),
    })
  return (
    <Page bar={<SaveBar busy={busy} disabled={photo.busy} error={errors.all} onPress={send} />} onBack={onBack} title={row ? 'Change package' : 'New package'}>
      <Choices label="Kind" onPress={setKind} options={planKinds.map((one) => [one, kindNames[one]] as const)} value={kind} />
      <NameFields errors={errors} example="Six facials" type={type} />
      <Card title="Visits in it">
        {sessions.map((session, i) => (
          <Box key={keyOf(session)}>
            <Strong>{nameOf(keyOf(session))}</Strong>
            <Row>
              <Fill>
                <Input error={errors[`sessions.${i}.count`] && 'Enter 1 to 60.'} keyboardType="number-pad" label="How many times?" maxLength={2} onChangeText={(count) => setSessions(sessions.map((one, at) => (at === i ? { ...one, count } : one)))} value={session.count} />
              </Fill>
              <Link danger label="Remove" onPress={() => setSessions(sessions.filter((_, at) => at !== i))} />
            </Row>
          </Box>
        ))}
        {left.length > 0 && <Choices label="Add a service" onPress={add} options={left} value={undefined} />}
        {errors.sessions ? <Text tone="danger">{errors.sessions}</Text> : null}
        {worthPaise > 0 && <Text size="caption" tone="muted">One by one they cost {rupees(worthPaise)}.</Text>}
      </Card>
      <Input error={priceError(errors)} keyboardType="decimal-pad" label="Price of the package (₹)" {...type('price')} />
      <Input error={errors.validDays && 'Enter 1 to 730 days.'} keyboardType="number-pad" label="Valid for this many days" maxLength={3} {...type('days')} />
      {kind === 'membership' && <Input error={errors.discountBps && 'Enter 0 to 90.'} keyboardType="decimal-pad" label="Discount on all other services (%)" maxLength={5} {...type('discount')} />}
      <Text size="caption" tone="muted">Customers pay online. You get the money of each visit when it is done. If they cancel before the last day, they get back the visits they did not use. After the last day the rest is yours.</Text>
      <EndFields
        errors={errors}
        isActive={isActive}
        onActive={setActive}
        photo={photo}
      />
    </Page>
  )
}

function ProductForm(props: FormProps<ProductDto>) {
  const { row, onBack } = props
  const { busy, errors, photo, save, texts, type } = useForm(
    { ...commonOf(row), brand: row?.brand ?? '', price: row ? inForm(row.pricePaise) : '', size: row?.size ?? '', stock: row ? String(row.stock) : '' }, props
  )
  const [isActive, setActive] = useState(row?.isActive ?? true)
  const send = () =>
    save('products', productInputSchema, productSchema, {
      brand: texts.brand, description: texts.description, isActive, name: texts.name,
      pricePaise: toPaise(texts.price) ?? NaN,
      size: texts.size,
      stock: toCount(texts.stock),
    })
  return (
    <Page bar={<SaveBar busy={busy} disabled={photo.busy} error={errors.all} onPress={send} />} onBack={onBack} title={row ? 'Change product' : 'New product'}>
      <NameFields errors={errors} example="Shampoo" type={type} />
      <Row>
        <Fill><Input error={errors.brand} label="Brand (optional)" maxLength={60} {...type('brand')} /></Fill>
        <Fill><Input error={errors.size} label="Size (optional)" maxLength={40} placeholder="100 ml" {...type('size')} /></Fill>
      </Row>
      <Row>
        <Fill><Input error={priceError(errors)} keyboardType="decimal-pad" label="Price (₹)" {...type('price')} /></Fill>
        <Fill><Input error={errors.stock && 'Enter a number.'} keyboardType="number-pad" label="How many do you have?" maxLength={6} {...type('stock')} /></Fill>
      </Row>
      <EndFields
        errors={errors}
        isActive={isActive}
        onActive={setActive}
        photo={photo}
      />
    </Page>
  )
}

function CourseForm(props: FormProps<CourseDto>) {
  const { row, onBack } = props
  const { busy, errors, photo, save, texts, type } = useForm(
    {
      ...commonOf(row), certificate: row?.certificate ?? '', end: row?.endDate ?? '', freeDays: String(row?.freeCancelDays ?? 7),
      price: row ? inForm(row.pricePaise) : '', seats: row ? String(row.seats) : '', start: row?.startDate ?? '', timing: row?.timing ?? '',
    }, props
  )
  const [isActive, setActive] = useState(row?.isActive ?? true)
  const day = (name: 'start' | 'end') => ({ ...type(name), keyboardType: 'number-pad' as const, maxLength: 10, onChangeText: (text: string) => type(name).onChangeText(maskDate(text)), placeholder: '2027-02-01' })
  const send = () =>
    save('courses', courseInputSchema, courseSchema, {
      certificate: texts.certificate, description: texts.description, isActive, name: texts.name, timing: texts.timing,
      endDate: texts.end,
      freeCancelDays: toCount(texts.freeDays),
      pricePaise: toPaise(texts.price || '0') ?? NaN,
      seats: toCount(texts.seats),
      startDate: texts.start,
    })
  return (
    <Page bar={<SaveBar busy={busy} disabled={photo.busy} error={errors.all} onPress={send} />} onBack={onBack} title={row ? 'Change course' : 'New course'}>
      <NameFields errors={errors} example="Makeup basics" type={type} />
      <Row>
        <Fill><Input error={errors.startDate && 'Type it as 2027-02-01.'} label="First day (year-month-day)" {...day('start')} /></Fill>
        <Fill><Input error={errors.endDate && (/^\d{4}-\d\d-\d\d$/.test(texts.end) ? errors.endDate : 'Type it as 2027-02-01.')} label="Last day (year-month-day)" {...day('end')} /></Fill>
      </Row>
      <Input error={errors.timing} label="Days and times (optional)" maxLength={120} placeholder="Monday to Friday, 11 am to 1 pm" {...type('timing')} />
      <Input error={errors.certificate} label="Certificate (optional)" maxLength={120} {...type('certificate')} />
      <Row>
        <Fill><Input error={errors.pricePaise && 'Enter a price, or 0.'} keyboardType="decimal-pad" label="Price (₹, 0 is free)" {...type('price')} /></Fill>
        <Fill><Input error={errors.seats && 'Enter 1 to 1000.'} keyboardType="number-pad" label="Seats" maxLength={4} {...type('seats')} /></Fill>
      </Row>
      <Input error={errors.freeCancelDays && 'Enter 0 to 90 days.'} keyboardType="number-pad" label="Full price back until this many days before the start" maxLength={2} {...type('freeDays')} />
      <EndFields
        errors={errors}
        isActive={isActive}
        onActive={setActive}
        photo={photo}
      />
    </Page>
  )
}
