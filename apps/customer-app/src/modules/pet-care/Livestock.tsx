import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function LivestockPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Farm animals" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
