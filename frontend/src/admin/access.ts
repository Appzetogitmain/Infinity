import { useEffect, useState } from 'react'
import { staffAccessSchema, type StaffAccess } from '@shared/contracts/staff'
import { adminSession } from '../shell/session'

const everything: StaffAccess = { unrestricted: true, role: null, permissions: [] }

/** What the signed-in admin may open. undefined until the server has answered. */
export function useAccess(userId?: string) {
  const [answer, setAnswer] = useState<{ userId: string; access: StaffAccess }>()
  useEffect(() => {
    if (!userId) return
    adminSession.request('/staff/me/access', staffAccessSchema).then(
      (access) => setAnswer({ userId, access }),
      // The server refuses what an admin may not open, so without an answer the whole menu can be drawn.
      () => setAnswer({ userId, access: everything })
    )
  }, [userId])
  return userId && answer?.userId === userId ? answer.access : undefined
}
