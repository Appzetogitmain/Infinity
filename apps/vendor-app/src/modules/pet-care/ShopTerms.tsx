import { useCallback, useState } from 'react'
import { ApiRequestError } from '@shared/contracts/http'
import { returnReasonNames, returnStatsSchema, shopTermsSchema } from '@shared/contracts/pet-care/shop'
import type { ReturnReason, ShopTerms } from '@shared/contracts/pet-care/shop'
import { ChartColumn } from 'lucide-react-native'
import { api } from '../../api'
import { Box, Button, Empty, Failed, Input, Loading, Page, Strong, Text, useSay } from '../../ui'
import { useBusy, useLoad } from '../../useLoad'
import { inForm, toCount, toPaise } from './model'
import { Line } from './parts'
import { whyOf } from './why'

/** What the delivery costs, and how long it takes. */
export function TermsPage({ path, onBack }: { path: string; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/shop/terms`, shopTermsSchema), [path])
  const { data, error, reload } = useLoad(load)
  if (!data) return <Page onBack={onBack} title="Delivery">{error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}</Page>
  return <TermsForm onBack={onBack} path={path} saved={data} />
}

function TermsForm({ path, saved, onBack }: { path: string; saved: ShopTerms; onBack: () => void }) {
  const say = useSay()
  const [values, setValues] = useState({ days: String(saved.deliveryDays), freeFrom: inForm(saved.freeFromPaise), price: inForm(saved.deliveryPaise) })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, run] = useBusy()
  const field = (name: keyof typeof values, label: string, error: string) => (
    <Input keyboardType={name === 'days' ? 'number-pad' : 'decimal-pad'} label={label} maxLength={name === 'days' ? 2 : 8} onChangeText={(next) => {
      setValues((now) => ({ ...now, [name]: next }))
      setErrors((now) => ({ ...now, [error]: '', all: '' }))
    }} value={values[name]} {...(errors[error] ? { error: errors[error] } : {})} />
  )
  const save = () =>
    run(async () => {
      const deliveryPaise = toPaise(values.price)
      const freeFromPaise = toPaise(values.freeFrom)
      const deliveryDays = toCount(values.days)
      const checked = shopTermsSchema.safeParse({ deliveryDays, deliveryPaise, freeFromPaise })
      const wrong = {
        ...(deliveryPaise === undefined || deliveryPaise > 1_000_000 ? { deliveryPaise: 'Enter rupees, at most 10000. 0 if it is free.' } : {}),
        ...(freeFromPaise === undefined ? { freeFromPaise: 'Enter rupees. 0 if it is never free.' } : {}),
        ...(!deliveryDays || deliveryDays > 30 ? { deliveryDays: 'Enter 1 to 30 days.' } : {}),
      }
      if (!checked.success || Object.keys(wrong).length) return setErrors({ all: 'Please correct the fields above.', ...wrong })
      try {
        await api(`${path}/shop/terms`, shopTermsSchema, { body: checked.data, method: 'PUT' })
        say('Saved.', 'success')
        onBack()
      } catch (e) {
        setErrors({ ...(e instanceof ApiRequestError ? e.fieldErrors : {}), all: whyOf(e) })
      }
    })
  return (
    <Page onBack={onBack} title="Delivery">
      <Text tone="muted">Customers compare sellers by the price with the delivery. Orders you already have stay as they are.</Text>
      {field('price', 'Delivery for one order (₹)', 'deliveryPaise')}
      {field('freeFrom', 'Free delivery from (₹). 0 if it is never free.', 'freeFromPaise')}
      {field('days', 'Days until it arrives', 'deliveryDays')}
      {errors.all ? <Text tone="danger">{errors.all}</Text> : null}
      <Button busy={busy} label="Save" onPress={() => void save()} />
    </Page>
  )
}

/** Shows where a size guide or a description should be better. */
export function ReturnStatsPage({ path, onBack }: { path: string; onBack: () => void }) {
  const load = useCallback(() => api(`${path}/shop/returns`, returnStatsSchema), [path])
  const { data, error, reload } = useLoad(load)
  return (
    <Page onBack={onBack} onRefresh={reload} title="Why things come back">
      <Text tone="muted">The last 90 days, for each size and colour.</Text>
      {!data && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
      {data?.length === 0 && <Empty icon={ChartColumn}>Nothing came back, and nobody told us that a size was wrong.</Empty>}
      {data?.map((row) => (
        <Box key={`${row.product}/${row.variant}`}>
          <Strong>{[row.product, row.variant].filter(Boolean).join(', ')}</Strong>
          <Text>{row.returned} of {row.sold} came back</Text>
          {Object.entries(row.reasons).filter(([, count]) => count > 0).sort(([, a], [, b]) => b - a).map(([reason, count]) => <Line key={reason} name={returnReasonNames[reason as ReturnReason] ?? reason} value={String(count)} />)}
          {row.tooSmall > 0 && <Line name="Customers say it is too small" value={String(row.tooSmall)} />}
          {row.tooLarge > 0 && <Line name="Customers say it is too large" value={String(row.tooLarge)} />}
          {row.tooSmall + row.tooLarge > 1 && <Text size="caption" tone="muted">Look at the size guide of this product. If it is wrong, tell our team.</Text>}
        </Box>
      ))}
    </Page>
  )
}
