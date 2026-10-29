import { useEffect, useSyncExternalStore, type ReactElement } from 'react'

import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'

// A message for work that ends after its screen closed (the picture and
// people of a new group). ponytail: one module-level notice, like
// DeletedChatNotice; it names the room, so a switch of account cannot
// make it ambiguous, and it is cleared when the account on screen changes
let notice: string | null = null
const listeners = new Set<() => void>()

export function showBackgroundNotice(message: string | null): void {
  notice = message
  listeners.forEach(listener => {
    listener()
  })
}

function useBackgroundNotice(): string | null {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => notice
  )
}

/** Mounted once per account on screen: leaving it clears the notice. */
export function BackgroundNotice(): ReactElement {
  const notice = useBackgroundNotice()
  useEffect(
    () => () => {
      showBackgroundNotice(null)
    },
    []
  )
  return (
    <PaneSnackbar
      open={notice !== null}
      autoHideDuration={8000}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      message={notice}
      onClose={() => {
        showBackgroundNotice(null)
      }}
      data-testid="background-notice"
    />
  )
}
