import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { B2bSettings } from '@shared/contracts/b2b'
import { box, Field, IconButton, Panel, PillTabs, Switch } from '../../../admin/look'
import { BannersPage, CategoriesPage } from './Catalog'
import { HomeProducts } from './HomeProducts'
import { SettingsForm, type Change } from './Settings'

const tabs = [
  { value: 'layout' as const, label: 'Sections and words' },
  { value: 'products' as const, label: 'Products on home' },
  { value: 'banners' as const, label: 'Banners' },
  { value: 'categories' as const, label: 'Categories' },
]

/** Everything on the first page of the app for buyers, in one place. */
export function HomePage() {
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('layout')
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'layout' && <SettingsForm>{(form, change) => <Fields form={form} change={change} />}</SettingsForm>}
      {tab === 'products' && <SettingsForm>{(form, change) => <HomeProducts form={form} change={change} />}</SettingsForm>}
      {tab === 'banners' && <BannersPage />}
      {tab === 'categories' && <CategoriesPage />}
    </div>
  )
}

function Fields({ form, change }: { form: B2bSettings; change: Change }) {
  const move = (index: number, by: 1 | -1) => {
    const sections = [...form.sections]
    const [one] = sections.splice(index, 1)
    if (one) sections.splice(index + by, 0, one)
    change({ sections })
  }
  const edit = (index: number, patch: Partial<B2bSettings['sections'][number]>) => change({ sections: form.sections.map((s, i) => (i === index ? { ...s, ...patch } : s)) })
  const word = (label: string, key: 'searchHint' | 'bannerButton' | 'rfqText' | 'rfqButton', max: number, note?: string) => (
    <Field label={label} note={note}>
      <input className={box} maxLength={max} value={form.texts[key]} onChange={(e) => change({ texts: { ...form.texts, [key]: e.target.value } })} />
    </Field>
  )
  return (
    <>
      <Panel title="Home page of the app" note="The parts of the first page, from top to bottom.">
        <div className="space-y-3">
          {form.sections.map((section, i) => (
            <div key={section.key} className="flex items-center gap-3">
              <IconButton icon={ArrowUp} tone="grey" label={`Move ${section.title} up`} disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton icon={ArrowDown} tone="grey" label={`Move ${section.title} down`} disabled={i === form.sections.length - 1} onClick={() => move(i, 1)} />
              <input aria-label={`Title of ${section.key}`} className={box} maxLength={60} value={section.title} onChange={(e) => edit(i, { title: e.target.value })} />
              <Switch on={section.isShown} label={`${section.title} is shown`} onChange={(isShown) => edit(i, { isShown })} />
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Words on the home page" note="Leave one empty to hide it. The quotation button needs a text.">
        <div className="grid gap-4 sm:grid-cols-2">
          {word('Hint in the search box', 'searchHint', 60, 'Shown until there are categories. Then their names take turns.')}
          {word('Button on banners', 'bannerButton', 20, 'Shown on banners that open a category.')}
          {word('Text about quotations', 'rfqText', 200)}
          {word('Quotation button', 'rfqButton', 30)}
        </div>
      </Panel>
    </>
  )
}
