import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function SittingWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Sitting"><Empty>This page is being built.</Empty></Page>
}
