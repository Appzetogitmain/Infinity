import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native'
import { couponSchema } from '@shared/contracts/food'
import type { CouponDto } from '@shared/contracts/food'
import { partnerCouponsSchema, restaurantCouponSchema } from '@shared/contracts/food/partner-offers'
import { ApiRequestError } from '@shared/contracts/http'
import { Plus, TicketPercent } from 'lucide-react-native'
import { api } from '../../../api'
import { colors, fs, shadow } from '../../../theme'
import { Box, Button, Choices, Empty, Failed, Fill, Heading, Input, Link, Loading, Page, Row, Sheet, Tag, Text, Toggle, useNow, useSay } from '../../../ui'
import { messageOf, useBusy, useLoad } from '../../../useLoad'
import { useBack } from '../more/shared'
import type { MoreProps } from '../more/shared'
import { audiences, couponStates, discountLine, discountTypes, endChoices, formOf, maskCode, readForm, stateOf, toFormErrors, usageLine, validityLine } from './model'
import type { CouponErrors, CouponForm } from './model'

/** The sheet that is open: a new coupon, or one that is being changed. */
type Open = { coupon?: CouponDto }

/**
 * The restaurant's own coupons: each with whether customers can use it now, how often it was used and until when it runs.
 * A coupon is made and changed in a sheet, and switched off and on in the list. It works only at this restaurant.
 */
export function Coupons({ shop, onBack }: MoreProps) {
  const say = useSay()
  const now = useNow(60_000)
  const path = `/food/partner/restaurants/${shop.id}/coupons`
  const load = useCallback(() => api(path, partnerCouponsSchema), [path])
  const { data, error, reload, change } = useLoad(load, 0, `food-coupons-${shop.id}`)
  const [open, setOpen] = useState<Open>()
  const [problem, setProblem] = useState('')
  const [switching, run] = useBusy()
  const close = useCallback(() => setOpen(undefined), [])
  useBack(open ? close : onBack)

  /** Shown at once. When the server refuses, the list is read again and says why. */
  const setActive = (coupon: CouponDto, isActive: boolean) =>
    void run(async () => {
      setProblem('')
      change((list) => list.map((each) => (each.id === coupon.id ? { ...each, isActive } : each)))
      try {
        await api(`${path}/${coupon.id}`, couponSchema, { body: { isActive }, method: 'PATCH' })
      } catch (e) {
        setProblem(messageOf(e))
        await reload()
      }
    })

  const saved = (coupon: CouponDto, isNew: boolean) => {
    change((list) => (isNew ? [coupon, ...list] : list.map((each) => (each.id === coupon.id ? coupon : each))))
    close()
    say(isNew ? `${coupon.code} is ready for your customers.` : `${coupon.code} was changed.`, 'success')
  }

  return (
    <Page
      float={
        data && (
          <Pressable accessibilityLabel="New coupon" accessibilityRole="button" onPress={() => setOpen({})} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
            <Plus color={colors.white} size={18} />
            <NativeText style={styles.addText}>New coupon</NativeText>
          </Pressable>
        )
      }
      onBack={onBack}
      onRefresh={reload}
      overlay={open && <CouponSheet coupon={open.coupon} key={open.coupon?.id ?? 'new'} onClose={close} onSaved={saved} path={path} shopId={shop.id} />}
      title="Offers & coupons"
    >
      <Box>
        <NativeText style={styles.heroTitle}>Bring customers back</NativeText>
        <Text tone="muted">Make your own promo codes for {shop.name}. Customers see them on your menu and type the code when they order.</Text>
      </Box>
      <Heading>My coupons</Heading>
      {!data ? (
        error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />
      ) : (
        <>
          {problem || error ? <Text size="caption" tone="danger">{problem || error}</Text> : null}
          {data.length === 0 ? (
            <Empty icon={TicketPercent}>No coupons yet. Make a code to bring customers back.</Empty>
          ) : (
            data.map((coupon) => (
              <CouponCard coupon={coupon} disabled={switching} key={coupon.id} now={now} onEdit={() => setOpen({ coupon })} onSwitch={(isActive) => setActive(coupon, isActive)} />
            ))
          )}
        </>
      )}
    </Page>
  )
}

function CouponCard({ coupon, now, disabled, onSwitch, onEdit }: {
  coupon: CouponDto
  now: number
  disabled: boolean
  onSwitch: (isActive: boolean) => void
  onEdit: () => void
}) {
  const state = stateOf(coupon, now)
  const [label, tone] = couponStates[state]
  return (
    <Box>
      <Row>
        <Fill>
          <View style={styles.codeLine}>
            <NativeText style={styles.code}>{coupon.code}</NativeText>
            <Tag label={label} tone={tone} />
          </View>
          <Text>{discountLine(coupon)}</Text>
        </Fill>
        {/* An ended coupon cannot be switched on: give it a new end first. */}
        <Toggle disabled={disabled || state === 'expired'} label={`${coupon.code} on or off`} onChange={onSwitch} value={coupon.isActive} />
      </Row>
      <Text size="caption" tone="muted">{usageLine(coupon)} · {validityLine(coupon, now)}</Text>
      {coupon.isFirstOrderOnly || coupon.perUserLimit !== null ? (
        <Text size="caption" tone="muted">
          {[
            coupon.isFirstOrderOnly ? "Only for a customer's first order" : '',
            coupon.perUserLimit === null ? '' : `${coupon.perUserLimit} ${coupon.perUserLimit === 1 ? 'use' : 'uses'} for each customer`,
          ].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      <Link label={`Change ${coupon.code}`} onPress={onEdit} />
    </Box>
  )
}

function CouponSheet({ coupon, shopId, path, onClose, onSaved }: {
  coupon: CouponDto | undefined
  shopId: string
  path: string
  onClose: () => void
  onSaved: (coupon: CouponDto, isNew: boolean) => void
}) {
  const [form, setForm] = useState(() => formOf(coupon))
  const [errors, setErrors] = useState<CouponErrors>({})
  const [busy, run] = useBusy()
  const isPercent = form.type === 'percent'

  const set = <K extends keyof CouponForm>(name: K, value: CouponForm[K]) => {
    setForm((was) => ({ ...was, [name]: value }))
    setErrors((was) => ({ ...was, form: undefined, [name]: undefined }))
  }

  const send = () => {
    const read = readForm(form, coupon, Date.now())
    if ('errors' in read) return setErrors(read.errors)
    const checked = restaurantCouponSchema(shopId).safeParse(read.body)
    if (!checked.success) {
      return setErrors(toFormErrors(Object.fromEntries(checked.error.issues.map(({ path: where, message }) => [String(where[0]), message]))))
    }
    setErrors({})
    void run(async () => {
      try {
        const saved = await api(coupon ? `${path}/${coupon.id}` : path, couponSchema, { body: read.body, method: coupon ? 'PUT' : 'POST' })
        onSaved(saved, !coupon)
      } catch (e) {
        const fields = toFormErrors(e instanceof ApiRequestError ? (e.fieldErrors ?? {}) : {})
        // A refusal that names no field, such as no internet, is shown above the button.
        setErrors(Object.keys(fields).length ? fields : { form: messageOf(e) })
      }
    })
  }

  return (
    <Sheet onClose={onClose} title={coupon ? `Change ${coupon.code}` : 'New coupon'}>
      <Input
        autoCapitalize="characters"
        autoCorrect={false}
        error={errors.code}
        label="Coupon code"
        maxLength={20}
        onChangeText={(text) => set('code', maskCode(text))}
        placeholder="For example SPICE50"
        value={form.code}
      />
      <Choices label="Discount" onPress={(id) => set('type', id)} options={discountTypes} value={form.type} />
      <Input
        error={errors.value}
        keyboardType="decimal-pad"
        label={isPercent ? 'Discount (%)' : 'Discount (₹)'}
        maxLength={isPercent ? 6 : 9}
        onChangeText={(text) => set('value', text)}
        placeholder={isPercent ? 'For example 20' : 'For example 100'}
        value={form.value}
      />
      <Input
        error={errors.minOrder}
        keyboardType="decimal-pad"
        label="Minimum order (₹, optional)"
        maxLength={9}
        onChangeText={(text) => set('minOrder', text)}
        placeholder="For example 299"
        value={form.minOrder}
      />
      {isPercent && (
        <Input
          error={errors.maxDiscount}
          keyboardType="decimal-pad"
          label="Maximum discount (₹, optional)"
          maxLength={9}
          onChangeText={(text) => set('maxDiscount', text)}
          placeholder="For example 150"
          value={form.maxDiscount}
        />
      )}
      <Choices label="Who can use it" onPress={(id) => set('audience', id)} options={audiences} value={form.audience} />
      <Input
        error={errors.usageLimit}
        keyboardType="number-pad"
        label="Total uses allowed (optional)"
        maxLength={6}
        onChangeText={(text) => set('usageLimit', text)}
        placeholder="For example 100"
        value={form.usageLimit}
      />
      <Input
        error={errors.perUser}
        keyboardType="number-pad"
        label="Uses for each customer (optional)"
        maxLength={6}
        onChangeText={(text) => set('perUser', text)}
        placeholder="For example 1"
        value={form.perUser}
      />
      <Choices label="Runs for" onPress={(id) => set('ends', id)} options={endChoices(coupon)} value={form.ends} />
      {errors.ends ? <Text size="caption" tone="danger">{errors.ends}</Text> : null}
      {errors.form ? <Text tone="danger">{errors.form}</Text> : null}
      <Button busy={busy} label={coupon ? 'Save changes' : 'Create coupon'} onPress={send} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  heroTitle: { color: colors.deep, fontSize: fs.section, fontWeight: '700' },
  codeLine: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 2 },
  code: { color: colors.text, fontSize: fs.section, fontWeight: '700', letterSpacing: 0.5 },
  add: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 24, bottom: 16, flexDirection: 'row', gap: 6, height: 48, paddingHorizontal: 18, position: 'absolute', right: 16, ...shadow },
  addText: { color: colors.white, fontSize: fs.body, fontWeight: '700' },
  pressed: { opacity: 0.6 },
})
