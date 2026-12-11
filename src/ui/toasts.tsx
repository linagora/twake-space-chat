// The toasts of the app (D374, D488, D636): one host draws them one at a
// time, in the order they were asked for, with the bare twake-mui Snackbar.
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

/**
 * How long a toast of information without action stays (D636). twake-mui
 * defaults to 2 s (its theme), too short to read a sentence.
 */
export const TOAST_MS = 4000

/** What a screen asks to show. */
export interface Toast {
  message: string
  /**
   * Its one button, or link, besides Close; `close` closes the toast. A
   * toast with an action stays until closed (WCAG 2.2.1).
   */
  action?: (close: () => void) => ReactNode
  /**
   * Goes by itself after this long, even with an action: for a popup that
   * offers a follow-up but asks nothing (« Saved to Drive », « Organize »).
   */
  autoHideMs?: number
  /** An error stays until closed (WCAG 2.2.1). */
  isError?: boolean
  /** Toasts of one kind are closed together by `dismissToasts`. */
  kind?: string
  testId?: string
}

interface Queued extends Toast {
  id: number
}

// ponytail: one module-level queue for the page; the toasts are told by event
// handlers that may have unmounted by the time they show (the selection bar,
// a page that closed)
let queue: readonly Queued[] = []
let lastId = 0
const listeners = new Set<() => void>()

function setQueue(next: readonly Queued[]): void {
  queue = next
  listeners.forEach(listener => {
    listener()
  })
}

/**
 * Asks for a toast. It shows at once when none is on screen, else after the
 * ones asked before it: a toast that stays until closed keeps its place, so
 * that an Undo is never pushed away (D636).
 * Used by every screen that says what came of an action.
 */
export function showToast(toast: Toast): void {
  lastId += 1
  setQueue([...queue, { ...toast, id: lastId }])
}

/**
 * « The action failed: <reason> », an error toast, for an action that has
 * no place of its own to say it (a menu, a bar that closed).
 * Used by RoomHeaderMenu, RoomRowMenu, RoomSelectionBar and DirectBanners.
 */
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

/** Closes every toast of `kind`, shown or waiting. */
export function dismissToasts(kind: string): void {
  setQueue(queue.filter(toast => toast.kind !== kind))
}

function dismiss(id: number): void {
  setQueue(queue.filter(toast => toast.id !== id))
}

/**
 * The one place toasts are drawn: the first of the queue, as a twake-mui
 * Snackbar at the bottom centre of the window (D488). It reads the queue with
 * useSyncExternalStore. A toast of information goes after TOAST_MS (MUI pauses
 * it under the pointer) or a click elsewhere; one with an action, or an
 * error, has no timer, a Close button, and ignores clicks elsewhere.
 * Mounted once by App (and by the specs, through withToasts); unmounting it
 * drops what was waiting. In a portal of its own, added to the page when it
 * shows: an open dialog hides the rest of the page from screen readers
 * (`aria-hidden`), and an error of that dialog must still be heard.
 */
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
        // A new toast starts its own timer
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
