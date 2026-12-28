import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function LivestockWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Farm visits"><Empty>This page is being built.</Empty></Page>
}
