import type { FeatureProps } from './features'
import { Body, Header, Notice } from './parts'

export function PacksPages({ onBack }: FeatureProps) {
  return (
    <>
      <Header onBack={onBack} title="Packs of days" />
      <Body><Notice body="This page is being built." title="Not ready yet" /></Body>
    </>
  )
}
