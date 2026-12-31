import {
  useEffect,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode
} from 'react'

import { Portal, Snackbar } from '@linagora/twake-mui'

import { ToastClose } from './ToastClose'
import { describeError } from './describeError'
import { type Translate } from './useI18n'

export const TOAST_MS = 4000

export interface Toast {
  message: string
  action?: (close: () => void) => ReactNode
  autoHideMs?: number
  isError?: boolean
  isFirst?: boolean
  kind?: string
  testId?: string
}

interface Queued extends Toast {
  id: number
}

let queue: readonly Queued[] = []
let lastId = 0
const listeners = new Set<() => void>()

function setQueue(next: readonly Queued[]): void {
  queue = next
  listeners.forEach(listener => {
    listener()
  })
}

export function showToast(toast: Toast): void {
  lastId += 1
  const queued = { ...toast, id: lastId }
  setQueue(toast.isFirst ? [queued, ...queue] : [...queue, queued])
}

export function showActionFailed(
  t: Translate,
  error: string | null | undefined,
  testId?: string
): void {
  showToast({
    message: t('chat.actionFailed', { reason: describeError(t, error) }),
    isError: true,
    testId
  })
}

export function dismissToasts(kind: string): void {
  setQueue(queue.filter(toast => toast.kind !== kind))
}

function dismiss(id: number): void {
  setQueue(queue.filter(toast => toast.id !== id))
}

export function ToastHost(): ReactElement | null {
  const shown = useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => queue[0]
  )
  useEffect(
    () => () => {
      setQueue([])
    },
    []
  )
  if (!shown) return null
  const close = (): void => {
    dismiss(shown.id)
  }
  const isSticky = shown.isError === true || shown.action !== undefined
  return (
    <Portal>
      <Snackbar
        key={shown.id}
        open
        autoHideDuration={shown.autoHideMs ?? (isSticky ? null : TOAST_MS)}
        message={shown.message}
        data-testid={shown.testId}
        onClose={(_event, reason) => {
          if (!isSticky || reason !== 'clickaway') close()
        }}
        action={
          isSticky ? (
            <>
              {shown.action?.(close)}
              <ToastClose onClose={close} />
            </>
          ) : undefined
        }
      />
    </Portal>
  )
}
