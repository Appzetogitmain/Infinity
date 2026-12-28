import { useEffect, useMemo, useState } from 'react'
import { shownModulesSchema } from '@shared/contracts/admin'
import { api } from './api'
import { services } from './ServiceCard'

/** The services to show. Admins hide some under Modules Toggle. All of them until the server answers. */
export function useShownServices() {
  const [shown, setShown] = useState<string[]>()
  useEffect(() => {
    api('/modules', shownModulesSchema).then(
      (data) => setShown(data.modules),
      () => {} // without an answer nothing is hidden
    )
  }, [])
  return useMemo(() => (shown ? services.filter(([id]) => shown.includes(id)) : services), [shown])
}
