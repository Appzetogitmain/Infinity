import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function TrainingPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Training" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
