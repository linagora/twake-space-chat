import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import {
  type DeviceVerification,
  type VerificationPhase
} from '@/domain/encryption'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount } from './queries'

function reopens(
  previous: VerificationPhase | null,
  next: DeviceVerification | null
): boolean {
  return next?.phase !== previous && next?.phase !== 'cancelled'
}

function refreshTrust(queryClient: QueryClient, accountKey: string): void {
  void refreshAccount(queryClient, accountKey)
  void queryClient.invalidateQueries({
    queryKey: chatKeys.mediaAll(accountKey)
  })
}

export function useDeviceVerification(): {
  verification: DeviceVerification | null
  hide: () => void
} {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [verification, setVerification] = useState<DeviceVerification | null>(
    null
  )
  const [isHidden, setIsHidden] = useState(false)

  useEffect(() => {
    let previous: VerificationPhase | null = null
    const refresh = (): void => {
      void app.encryption.verification.fetch().then(next => {
        if (reopens(previous, next)) setIsHidden(false)
        previous = next?.phase ?? null
        setVerification(next)
        if (next?.phase === 'done') refreshTrust(queryClient, accountKey)
        return next
      })
    }
    refresh()
    return app.encryption.verification.subscribe(refresh)
  }, [app, accountKey, queryClient])

  return {
    verification: isHidden ? null : verification,
    hide: () => {
      setIsHidden(true)
    }
  }
}
