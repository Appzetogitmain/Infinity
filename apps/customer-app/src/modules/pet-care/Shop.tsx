import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function ShopPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Food and accessories" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
