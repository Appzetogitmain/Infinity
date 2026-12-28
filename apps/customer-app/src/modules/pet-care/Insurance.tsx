import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function InsurancePages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Pet insurance" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
