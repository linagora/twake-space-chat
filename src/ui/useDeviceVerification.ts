import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import {
  type DeviceVerification,
  type VerificationPhase
} from '@/domain/encryption'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount } from './queries'

/** A new phase shows the dialog again after the last one was closed. */
function reopens(
  previous: VerificationPhase | null,
  next: DeviceVerification | null
): boolean {
  return next?.phase !== previous && next?.phase !== 'cancelled'
}

/**
 * The banner and every lock icon follow the new trust, and an encrypted
 * picture may be readable now.
 */
function refreshTrust(queryClient: QueryClient, accountKey: string): void {
  void refreshAccount(queryClient, accountKey)
  void queryClient.invalidateQueries({
    queryKey: chatKeys.mediaAll(accountKey)
  })
}

/**
 * The verification with another device to show, null when there is none or
 * the user closed it.
 *
 * How it works: an Effect subscribes to the verification port of the shared
 * worker and fetches it again on every push; the closing is kept in React
 * state until a new phase starts. Once a verification is done, the account
 * queries are refreshed so that the trust shown everywhere follows.
 *
 * Used by: DeviceVerificationDialog.
 *
 * @returns `verification`, and `hide`, which hides it on this screen only.
 */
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
    // Not useSyncExternalStore: the port only signals a change, and its
    // snapshot comes back from the shared worker as a promise (`fetch`)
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
