import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function ShopWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Shop"><Empty>This page is being built.</Empty></Page>
}
