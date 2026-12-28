import { useState, type ComponentType } from 'react'
import { PillTabs } from './look'

/** One page where several lists belong to the same job, with a switch between them. */
export const tabbed = (tabs: [label: string, Content: ComponentType][]) =>
  function TabbedPage() {
    const [chosen, setChosen] = useState(tabs[0]![0])
    const [, Content] = tabs.find(([label]) => label === chosen)!
    return (
      <div className="space-y-4">
        <PillTabs value={chosen} onChange={setChosen} tabs={tabs.map(([label]) => ({ value: label, label }))} />
        <Content key={chosen} />
      </div>
    )
  }
