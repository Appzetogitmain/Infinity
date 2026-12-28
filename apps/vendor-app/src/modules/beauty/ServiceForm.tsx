import { useState } from 'react'
import { genders, safetyChecks, serviceCategories, serviceInputSchema, serviceSchema } from '@shared/contracts/beauty'
import type { SalonDto, ServiceDto } from '@shared/contracts/beauty'
import { ApiRequestError } from '@shared/contracts/http'
import { api } from '../../api'
import { Box, Button, Card, Choices, Fill, Input, Link, Page, Row, Text, useSay } from '../../ui'
import { useBusy } from '../../useLoad'
import { salonPath } from './data'
import { categoryNames, exampleNames, inForm, newId, servesNames, toBps, toList, toMinutes, toPaise } from './model'
import { problemsIn, reasonOf, ToggleRow } from './parts'

type Line = { id: string; label: string; price: string; minutes: string }
const toLine = ({ id, label, pricePaise, minutes }: ServiceDto['options'][number]): Line => ({ id, label, minutes: String(minutes), price: inForm(pricePaise) })
const emptyLine = (): Line => ({ id: newId(), label: '', minutes: '', price: '' })
const fromLine = ({ id, label, price, minutes }: Line) => ({ id, label, minutes: toMinutes(minutes), pricePaise: toPaise(price) ?? NaN })

const checkNames = { blade: 'New blade', none: 'None', tools: 'Clean tools' } as const

/** Choices or extras, each with its own price and time. */
function Lines({ name, lines, errors, onChange, isOptional = false }: { name: 'options' | 'addons'; lines: Line[]; errors: Record<string, string>; onChange: (lines: Line[]) => void; isOptional?: boolean }) {
  return (
    <>
      {lines.map((line, i) => {
        const change = (part: Partial<Line>) => onChange(lines.map((one, at) => (at === i ? { ...one, ...part } : one)))
        const at = `${name}.${i}`
        return (
          <Box key={line.id}>
            <Input error={errors[`${at}.label`]} label="Name" maxLength={60} onChangeText={(label) => change({ label })} placeholder={name === 'options' ? 'Short hair' : 'Remove old gel'} value={line.label} />
            <Row>
              <Fill>
                <Input error={errors[`${at}.pricePaise`] && 'Enter a price, such as 499.'} keyboardType="decimal-pad" label="Price (₹)" maxLength={9} onChangeText={(price) => change({ price })} value={line.price} />
              </Fill>
              <Fill>
                <Input error={errors[`${at}.minutes`] && (name === 'options' ? 'Enter 5 to 600.' : 'Enter 0 to 240.')} keyboardType="number-pad" label="Minutes" maxLength={3} onChangeText={(minutes) => change({ minutes })} value={line.minutes} />
              </Fill>
            </Row>
            {(isOptional || lines.length > 1) && <Link danger label="Remove" onPress={() => onChange(lines.filter((_, one) => one !== i))} />}
          </Box>
        )
      })}
      <Link label={name === 'options' ? '+ Add another price' : '+ Add an extra'} onPress={() => onChange([...lines, emptyLine()])} />
    </>
  )
}

/** Adds a service or changes one. Visits that are already booked keep their name, price and time. */
export function ServiceForm({ salonId, serves, service, services, onBack, onDone }: { salonId: string; serves: SalonDto['serves']; service?: ServiceDto | undefined; services: readonly ServiceDto[]; onBack: () => void; onDone: () => Promise<void> }) {
  const say = useSay()
  const [busy, run] = useBusy()
  const [category, setCategory] = useState(service?.category ?? 'hair')
  const [forWhom, setForWhom] = useState(service?.forWhom ?? serves)
  const [safetyCheck, setCheck] = useState(service?.safetyCheck ?? 'none')
  const [options, setOptions] = useState(() => service?.options.map(toLine) ?? [emptyLine()])
  const [addons, setAddons] = useState(() => service?.addons.map(toLine) ?? [])
  const [comboOf, setCombo] = useState<readonly string[]>(service?.comboOf ?? [])
  const [flags, setFlags] = useState({
    isActive: service?.isActive ?? true,
    isAtHome: service?.isAtHome ?? false,
    isGapFree: service?.isGapFree ?? false,
    needsPatchTest: service?.needsPatchTest ?? false,
  })
  const [texts, setTexts] = useState({
    advance: String((service?.advanceBps ?? 0) / 100),
    freeDays: String(service?.freeCancelDays ?? 0),
    cleanup: String(service?.cleanupMinutes ?? 0),
    description: service?.description ?? '',
    expert: inForm(service?.levelExtraPaise.expert ?? 0),
    finish: String(service?.finishMinutes ?? 0),
    gap: String(service?.gapMinutes ?? 0),
    image: service?.image ?? '',
    name: service?.name ?? '',
    products: service?.products.join(', ') ?? '',
    repair: String(service?.repairDays ?? 0),
    senior: inForm(service?.levelExtraPaise.senior ?? 0),
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const kinds = genders.filter((one) => serves === 'all' || one === 'all' || one === serves)
  const type = (name: keyof typeof texts) => ({ onChangeText: (text: string) => setTexts((now) => ({ ...now, [name]: text })), value: texts[name] })
  const others = services.filter(({ id, isActive, comboOf: parts }) => id !== service?.id && isActive && !parts.length)

  const send = () =>
    run(async () => {
      const checked = serviceInputSchema.safeParse({
        ...flags, category, comboOf, forWhom, safetyCheck,
        addons: addons.map(fromLine),
        advanceBps: toBps(texts.advance),
        freeCancelDays: toMinutes(texts.freeDays),
        isAtHome: flags.isAtHome && category !== 'laser',
        cleanupMinutes: toMinutes(texts.cleanup),
        description: texts.description,
        finishMinutes: toMinutes(texts.finish),
        gapMinutes: toMinutes(texts.gap),
        image: texts.image.trim(),
        levelExtraPaise: { expert: toPaise(texts.expert || '0') ?? NaN, senior: toPaise(texts.senior || '0') ?? NaN },
        name: texts.name,
        options: options.map(fromLine),
        products: toList(texts.products),
        repairDays: toMinutes(texts.repair),
        sortOrder: service?.sortOrder ?? 0,
      })
      if (!checked.success) return setErrors({ ...problemsIn(checked.error), all: 'Please correct the fields above.' })
      setErrors({})
      const base = `${salonPath(salonId)}/services`
      try {
        await api(service ? `${base}/${service.id}` : base, serviceSchema, { body: checked.data, method: service ? 'PUT' : 'POST' })
        await onDone()
        say(service ? 'Service saved.' : 'Service added.', 'success')
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: reasonOf(e) })
      }
    })

  return (
    <Page onBack={onBack} title={service ? 'Change service' : 'New service'}>
      <Choices label="Kind" onPress={setCategory} options={serviceCategories.map((one) => [one, categoryNames[one]] as const)} value={category} />
      {category === 'spa' && <Text size="caption" tone="muted">Spa services are only booked in a room. Add your rooms under Team.</Text>}
      {category === 'bridal' && <Text size="caption" tone="muted">Customers can book a wedding many months ahead. Set the advance under Booking.</Text>}
      {category === 'laser' && <Text size="caption" tone="muted">Needs an approved clinic licence, a room, and a person with a qualification. A patch test is always asked for.</Text>}
      {errors.category ? <Text tone="danger">{errors.category}</Text> : null}
      <Input error={errors.name} label="Name" maxLength={80} placeholder={exampleNames[category]} {...type('name')} />
      <Input error={errors.description} label="Description (optional)" maxLength={500} multiline {...type('description')} />
      <Choices label="For whom?" onPress={setForWhom} options={kinds.map((one) => [one, servesNames[one]] as const)} value={forWhom} />
      {errors.forWhom ? <Text tone="danger">{errors.forWhom}</Text> : null}
      <Card title="Prices">
        <Text size="caption" tone="muted">Add one line for each choice, such as short and long hair.</Text>
        <Lines errors={errors} lines={options} name="options" onChange={setOptions} />
        {errors.options ? <Text tone="danger">{errors.options}</Text> : null}
      </Card>
      <Card title="Extras (optional)">
        <Lines errors={errors} isOptional lines={addons} name="addons" onChange={setAddons} />
      </Card>
      <Card title="Extra price for experience">
        <Row>
          <Fill>
            <Input error={errors['levelExtraPaise.senior'] && 'Enter a price.'} keyboardType="decimal-pad" label="Senior (₹)" {...type('senior')} />
          </Fill>
          <Fill>
            <Input error={errors['levelExtraPaise.expert'] && 'Enter a price.'} keyboardType="decimal-pad" label="Expert (₹)" {...type('expert')} />
          </Fill>
        </Row>
      </Card>
      <Card title="Booking">
        <Input error={errors.advanceBps && 'Enter 0 to 100.'} keyboardType="decimal-pad" label="Advance paid when booking (%, 0 is none)" maxLength={5} {...type('advance')} />
        <Input error={errors.freeCancelDays && (toBps(texts.advance) ? 'Enter 0 to 180 days.' : errors.freeCancelDays)} keyboardType="number-pad" label="Free to cancel until this many days before" maxLength={3} {...type('freeDays')} />
        <Text size="caption" tone="muted">Who cancels later loses the advance to you.</Text>
        {category !== 'laser' && <ToggleRow note="Also switch on visits at home in the salon settings." onChange={(isAtHome) => setFlags({ ...flags, isAtHome })} title="Can be done at the customer's home" value={flags.isAtHome} />}
      </Card>
      <Card title="Time in the calendar">
        <Input error={errors.gapMinutes} keyboardType="number-pad" label="Waiting time, such as colour that works in (minutes)" maxLength={3} {...type('gap')} />
        <Input error={errors.finishMinutes} keyboardType="number-pad" label="Work after the waiting time (minutes)" maxLength={3} {...type('finish')} />
        <ToggleRow note="They can serve someone else during the waiting time." onChange={(isGapFree) => setFlags({ ...flags, isGapFree })} title="Staff is free while waiting" value={flags.isGapFree} />
        <Input error={errors.cleanupMinutes} keyboardType="number-pad" label="Cleaning up afterwards (minutes)" maxLength={3} {...type('cleanup')} />
      </Card>
      <Card title="Safety">
        <ToggleRow note="Customers can then only book some time ahead, so the test can be done." onChange={(needsPatchTest) => setFlags({ ...flags, needsPatchTest })} title="Needs a patch test" value={flags.needsPatchTest || category === 'laser'} />
        <Choices label="What does the staff confirm?" onPress={setCheck} options={safetyChecks.map((one) => [one, checkNames[one]] as const)} value={category === 'nails' ? 'tools' : safetyCheck} />
        <Input error={errors.products} label="Products used, with commas between them" multiline placeholder="Ammonia colour, Aloe gel" {...type('products')} />
        <Input error={errors.repairDays && 'Enter 0 to 30 days.'} keyboardType="number-pad" label="Free repair for this many days (0 is none)" maxLength={2} {...type('repair')} />
      </Card>
      {others.length > 1 && (
        <Card title="Combo (optional)">
          <Text size="caption" tone="muted">Choose the services this combo contains. It cannot cost more than they do together.</Text>
          <Choices label="Services in it" onPress={(id) => setCombo((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]))} options={others.map(({ id, name }) => [id, name] as const)} value={comboOf} />
          {errors.comboOf ? <Text tone="danger">{errors.comboOf}</Text> : null}
        </Card>
      )}
      <Input autoCapitalize="none" error={errors.image && 'The photo link must start with https://'} keyboardType="url" label="Photo link, starts with https:// (optional)" maxLength={500} {...type('image')} />
      <Box>
        <ToggleRow onChange={(isActive) => setFlags({ ...flags, isActive })} title="Customers can book this" value={flags.isActive} />
      </Box>
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Save" onPress={() => void send()} />
    </Page>
  )
}
