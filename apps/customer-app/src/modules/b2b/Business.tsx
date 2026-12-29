import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { b2bBusinessTypes, b2bBuyerInputSchema, b2bBuyerSchema } from '@shared/contracts/b2b'
import type { B2bBuyer } from '@shared/contracts/b2b'
import { api } from '../../api'
import { UNDER_BAR } from './Home'
import { AddressFields, Btn, Failed, Field, Footer, Header, Label, Line, Loading, Notice, Pick, StatusPill, Words, box, emptyAddress, icons, problemsOf, showAddress, text, useAction } from './parts'
import { useB2b } from './store'

const states = { approved: ['Approved', 'done'], pending: ['Being checked', 'live'], rejected: ['Not approved', 'off'] } as const

/** Says what is missing before someone can order. Shows nothing for an approved business. */
export function BuyerGate() {
  const { buyer, buyerError, open, reloadBuyer } = useB2b()
  if (buyer?.status === 'approved') return null
  if (buyer === undefined) return buyerError ? <Failed error={buyerError} onRetry={() => void reloadBuyer()} /> : <Loading />
  const register = { label: buyer ? 'Correct it' : 'Register my business', onPress: () => open({ name: 'business' }) }
  if (buyer === null) return <Notice action={register} body="B2B is for businesses. We need your company name and GST number once." icon={icons.work} title="Register your business" />
  if (buyer.status === 'rejected') return <Notice action={register} body={buyer.rejectionReason} icon={icons.work} title="Your business was not approved" />
  return <Notice action={{ label: 'Check again', onPress: () => void reloadBuyer() }} body="We are checking your GST number. You can order as soon as it is approved." icon={icons.clock} title="Your business is being checked" />
}

export function AccountPage() {
  const { back, buyer, open } = useB2b()
  const { bottom } = useSafeAreaInsets()
  return (
    <>
      <Header onBack={back} title="My business" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + UNDER_BAR }]}>
        <BuyerGate />
        {buyer && <Details buyer={buyer} />}
        <Btn icon={icons.store} label="Verified suppliers" onPress={() => open({ name: 'suppliers' })} tone="plain" />
      </ScrollView>
    </>
  )
}

function Details({ buyer }: { buyer: B2bBuyer }) {
  const { open } = useB2b()
  const [label, tone] = states[buyer.status]
  return (
    <View style={box.card}>
      <View style={box.between}><Label style={[text.strong, box.fill]}>{buyer.companyName}</Label><StatusPill label={label} tone={tone} /></View>
      <Line label="GST number" value={buyer.gstin} />
      <Line label="Kind of business" value={buyer.businessType} />
      <Line label="Contact" value={buyer.contactName} />
      {buyer.email !== '' && <Line label="Email" value={buyer.email} />}
      <Words>{showAddress(buyer.address)}</Words>
      <Btn label="Edit" onPress={() => open({ name: 'business' })} tone="plain" />
    </View>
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
      <Header onBack={back} title="Business registration" />
      <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
        <Words>These details are printed on your purchase orders and GST invoices. A new company name or GST number is checked again.</Words>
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
