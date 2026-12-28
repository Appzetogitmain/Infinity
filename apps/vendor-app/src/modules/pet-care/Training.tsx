import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function TrainingWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Training plans"><Empty>This page is being built.</Empty></Page>
}
