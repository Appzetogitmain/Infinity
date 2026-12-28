import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function PacksWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Packs"><Empty>This page is being built.</Empty></Page>
}
