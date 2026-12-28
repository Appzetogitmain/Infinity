import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function SittingPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Pet sitting" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
