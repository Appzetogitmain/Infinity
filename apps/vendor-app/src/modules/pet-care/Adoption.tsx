import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function AdoptionWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Adoption"><Empty>This page is being built.</Empty></Page>
}
