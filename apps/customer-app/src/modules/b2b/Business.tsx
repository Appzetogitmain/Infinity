import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { b2bBusinessTypes, b2bBuyerInputSchema, b2bBuyerSchema } from '@shared/contracts/b2b'
import { api } from '../../api'
import { UNDER_BAR } from './Home'
import { AddressFields, Btn, Failed, Field, Footer, Header, Icon, Label, Loading, Notice, Pick, Press, StatusPill, Words, box, color, emptyAddress, icons, problemsOf, text, useAction } from './parts'
import { useB2b } from './store'

const states = { approved: ['Approved', 'done'], pending: ['Being checked', 'live'], rejected: ['Not approved', 'off'] } as const

/** Says what is missing before someone can order. Shows nothing for an approved business. */
export function BuyerGate() {
  const { buyer, buyerError, open, reloadBuyer } = useB2b()
  if (buyer?.status === 'approved') return null
  if (buyer === undefined) return buyerError ? <Failed error={buyerError} onRetry={() => void reloadBuyer()} /> : <Loading />
  const register = { label: buyer ? 'Correct it' : 'Add company details', onPress: () => open({ name: 'business' }) }
  if (buyer === null) return <Notice action={register} body="The supplier prints your company name and GST number on the invoice. You add them once." icon={icons.work} title="Add your company details" />
  if (buyer.status === 'rejected') return <Notice action={register} body={buyer.rejectionReason} icon={icons.work} title="Your company was not approved" />
  return <Notice action={{ label: 'Check again', onPress: () => void reloadBuyer() }} body="We are checking your GST number. You can order as soon as it is approved." icon={icons.clock} title="Your company is being checked" />
}

/** What belongs to this buyer in B2B. The name and phone are changed in the profile of the app. */
export function ProfilePage() {
  const { back, buyer, open, reset, user } = useB2b()
  const { bottom } = useSafeAreaInsets()
  const company = buyer ? `${buyer.companyName} · ${states[buyer.status][0]}` : 'For your GST invoice. Needed before the first order.'
  const rows = [
    [icons.receipt, 'My orders', 'Running and finished', () => reset({ name: 'orders' })],
    [icons.document, 'My quotations', 'Prices you asked suppliers for', () => reset({ name: 'rfqs' })],
    [icons.work, 'Company details', company, () => open({ name: 'business' })],
    [icons.store, 'Verified suppliers', 'Who sells here', () => open({ name: 'suppliers' })],
  ] as const
  return (
    <>
      <Header onBack={back} title="Profile" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + UNDER_BAR }]}>
        <View style={[box.card, box.row]}>
          <View style={styles.face}><Icon size={24} source={icons.person} tint={color.white} /></View>
          <View style={box.fill}>
            <Words style={styles.name}>{user.name}</Words>
            <Words>+91 {user.phone}</Words>
          </View>
        </View>
        <View style={[box.card, styles.list]}>
          {rows.map(([icon, title, note, onPress]) => (
            <Press key={title} onPress={onPress} style={styles.row}>
              <View style={styles.icon}><Icon size={18} source={icon} tint={color.brand} /></View>
              <View style={box.fill}>
                <Words style={text.strong}>{title}</Words>
                <Words style={text.small}>{note}</Words>
              </View>
              <View style={styles.forward}><Icon size={16} source={icons.chevron} tint={color.sub} /></View>
            </Press>
          ))}
        </View>
      </ScrollView>
    </>
  )
}

export function BusinessPage() {
  const { back, buyer, reloadBuyer, user } = useB2b()
  const { busy, error, run } = useAction()
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [form, setForm] = useState(() => ({
    address: buyer?.address ?? emptyAddress,
    businessType: buyer?.businessType ?? '',
    companyName: buyer?.companyName ?? '',
    contactName: buyer?.contactName ?? user.name,
    email: buyer?.email ?? '',
    gstin: buyer?.gstin ?? '',
  }))
  const change = (patch: Partial<typeof form>) => setForm((now) => ({ ...now, ...patch }))
  const save = async () => {
    const checked = b2bBuyerInputSchema.safeParse(form)
    setProblems(checked.success ? {} : problemsOf(checked.error.issues))
    if (!checked.success) return
    const worked = await run(async () => {
      await api('/b2b/buyer', b2bBuyerSchema, { body: checked.data, method: 'PUT' })
      await reloadBuyer()
    })
    if (worked) back()
  }
  return (
    <>
      <Header onBack={back} title="Company details" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        {buyer && (
          <View style={box.card}>
            <View style={box.between}><Label style={[text.strong, box.fill]}>{buyer.companyName}</Label><StatusPill label={states[buyer.status][0]} tone={states[buyer.status][1]} /></View>
            {buyer.rejectionReason !== '' && <Words style={text.error}>{buyer.rejectionReason}</Words>}
          </View>
        )}
        <Words>We print these details on your purchase orders and GST invoices, so you can claim the GST back. You fill them in once. A new company name or GST number is checked again.</Words>
        <Field error={problems.companyName} label="Company name, as on the GST certificate" maxLength={120} onChangeText={(companyName) => change({ companyName })} value={form.companyName} />
        <Field autoCapitalize="characters" autoCorrect={false} error={problems.gstin} label="GST number (GSTIN)" maxLength={15} onChangeText={(gstin) => change({ gstin: gstin.toUpperCase() })} value={form.gstin} />
        <Pick error={problems.businessType ? 'Choose the kind of business.' : ''} label="Kind of business" onPick={(businessType) => change({ businessType })} options={b2bBusinessTypes.map((type) => [type, type] as const)} value={form.businessType} />
        <Field error={problems.contactName} label="Contact person" maxLength={120} onChangeText={(contactName) => change({ contactName })} value={form.contactName} />
        <Field autoCapitalize="none" error={problems.email} keyboardType="email-address" label="Email (optional)" maxLength={120} onChangeText={(email) => change({ email: email.trim() })} value={form.email} />
        <AddressFields errors={problems} onChange={(address) => change({ address })} value={form.address} />
      </ScrollView>
      <Footer problem={error || (Object.keys(problems).length ? 'Please correct the marked fields.' : '')}>
        <Btn busy={busy} label="Save" onPress={() => void save()} />
      </Footer>
    </>
  )
}

const styles = StyleSheet.create({
  name: { color: color.text, fontSize: 18, fontWeight: '800' },
  face: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 26, height: 52, justifyContent: 'center', width: 52 },
  list: { gap: 0, paddingVertical: 4 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 8 },
  icon: { alignItems: 'center', backgroundColor: color.tint, borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  forward: { transform: [{ rotate: '-90deg' }] },
})
