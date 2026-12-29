import { useEffect, useState } from 'react'
import { Image } from 'react-native'
import { publicBrandSchema } from '@shared/contracts/business'
import { api, photoUrl } from './api'

/** The logo an admin saved for the Customer app. Empty until one is saved, or when it cannot be loaded. */
export function useBrandLogo() {
  const [uri, setUri] = useState('')
  useEffect(() => {
    api('/brand', publicBrandSchema)
      .then(async ({ userLogoUrl }) => {
        const address = photoUrl(userLogoUrl)
        // A phone answers true and the web preview answers nothing; both reject a picture that cannot load.
        if (address && (await Image.prefetch(address)) !== false) setUri(address)
      })
      .catch(() => {})
  }, [])
  return uri
}
