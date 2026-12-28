import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function TransportWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Pet transport"><Empty>This page is being built.</Empty></Page>
}
