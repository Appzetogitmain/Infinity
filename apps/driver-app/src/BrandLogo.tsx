import { useEffect, useState } from 'react'
import { Image } from 'react-native'
import { publicBrandSchema } from '@shared/contracts/business'
import { fileUrl } from '@shared/contracts/files'
import { api, API_BASE } from './api'

/** The logo an admin saved. Nothing shows until one is saved, or when it cannot be loaded. */
export function BrandLogo({ size = 64 }: { size?: number }) {
  const [uri, setUri] = useState('')
  useEffect(() => {
    api('/brand', publicBrandSchema).then(
      ({ logoUrl }) => setUri(fileUrl(API_BASE, logoUrl)),
      () => {}
    )
  }, [])
  return uri ? (
    <Image accessibilityLabel="Infinity" onError={() => setUri('')} resizeMode="contain" source={{ uri }} style={{ alignSelf: 'flex-start', height: size, marginBottom: 12, marginLeft: 26, width: size }} />
  ) : null
}
