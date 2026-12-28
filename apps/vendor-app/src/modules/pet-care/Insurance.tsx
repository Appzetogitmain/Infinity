import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function InsuranceWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Insurance"><Empty>This page is being built.</Empty></Page>
}
