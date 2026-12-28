import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function PhotographyPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Photo session" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
