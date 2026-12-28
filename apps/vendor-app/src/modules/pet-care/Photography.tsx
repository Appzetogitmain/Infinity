import { Empty, Page } from '../../ui'
import type { PartnerFeatureProps } from './features'

export function PhotographyWork({ onBack }: PartnerFeatureProps) {
  return <Page onBack={onBack} title="Photo sessions"><Empty>This page is being built.</Empty></Page>
}
