import { useState, type ComponentType } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PillTabs } from './look'

/** One page where several lists belong to the same job, with a switch between them. `?tab=Laundry` opens that one. */
export const tabbed = (tabs: [label: string, Content: ComponentType][]) =>
  function TabbedPage() {
    const [params] = useSearchParams()
    const [chosen, setChosen] = useState(() => (tabs.find(([label]) => label === params.get('tab')) ?? tabs[0]!)[0])
    const [, Content] = tabs.find(([label]) => label === chosen)!
    return (
      <div className="space-y-4">
        <PillTabs value={chosen} onChange={setChosen} tabs={tabs.map(([label]) => ({ value: label, label }))} />
        <Content key={chosen} />
      </div>
    )
  }
