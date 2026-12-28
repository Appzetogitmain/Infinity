import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function AdoptionPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Adopt a pet" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
