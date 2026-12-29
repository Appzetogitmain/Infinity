import { useEffect, useState } from 'react'
import { Image } from 'react-native'
import { publicBrandSchema } from '@shared/contracts/business'
import { api, photoUrl } from './api'
import infinity from './images/infinity.png'

/** The logo an admin saved for this app, or the Infinity logo until there is one that loads. */
export function BrandLogo({ size = 64 }: { size?: number }) {
  const [uri, setUri] = useState('')
  useEffect(() => {
    api('/brand', publicBrandSchema).then(
      ({ partnerLogoUrl }) => setUri(photoUrl(partnerLogoUrl)),
      () => {}
    )
  }, [])
  return (
    <Image accessibilityLabel="Infinity" onError={() => setUri('')} resizeMode="contain" source={uri ? { uri } : infinity} style={{ height: size, width: size }} />
  )
}
