import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function TransportPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Pet transport" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
