import { useEffect, useState } from 'react'
import { Image } from 'react-native'
import { publicBrandSchema } from '@shared/contracts/business'
import { fileUrl } from '@shared/contracts/files'
import { api, API_BASE } from './api'
import infinity from './images/infinity.png'

/** The logo an admin saved for this app, or the Infinity logo until there is one that loads. */
export function BrandLogo({ size = 64 }: { size?: number }) {
  const [uri, setUri] = useState('')
  useEffect(() => {
    api('/brand', publicBrandSchema).then(
      ({ captainLogoUrl }) => setUri(fileUrl(API_BASE, captainLogoUrl)),
      () => {}
    )
  }, [])
  return (
    <Image accessibilityLabel="Infinity" onError={() => setUri('')} resizeMode="contain" source={uri ? { uri } : infinity} style={{ alignSelf: 'flex-start', height: size, marginBottom: 12, marginLeft: 26, width: size }} />
  )
}
