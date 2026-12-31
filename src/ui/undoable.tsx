import { Button } from '@linagora/twake-mui'

import { held, sendHeld } from '@/app/heldActions'
import { finishBeforeTeamsCloses, isTeamsTab } from '@/app/teamsTab'
import { type Result } from '@/domain/result'

import { dismissToasts, showActionFailed, showToast } from './toasts'
import { type Translate } from './useI18n'

type Action = (isPageClosing: boolean) => Promise<Result<string>>

export const UNDO_MS = 8_000
const KIND = 'undo'
const DONE: Result<string> = { ok: true }

const sendOnPageHide = (): void => void sendHeld(true)
// The last event that a phone is sure to give a page
const sendOnceHidden = (): void => {
  if (document.visibilityState === 'hidden') sendOnPageHide()
}

export function showUndo(
  t: Translate,
  message: string,
  undo: () => void
): void {
  void sendHeld()
  dismissToasts(KIND)
  showToast({
    kind: KIND,
    message,
    isFirst: true,
    autoHideMs: UNDO_MS,
    testId: 'undo-notice',
    action: close => (
      <Button
        color="inherit"
        size="small"
        data-testid="undo"
        onClick={() => {
          undo()
          close()
        }}
      >
        {t('header.undoDelete')}
      </Button>
    )
  })
}

function hold(t: Translate, message: string, actions: readonly Action[]): void {
  const release = (): void => {
    clearTimeout(timer)
    held.delete(send)
  }
  const send = async (isPageClosing: boolean): Promise<void> => {
    release()
    dismissToasts(KIND)
    const results = await Promise.all(
      actions.map(action => action(isPageClosing))
    )
    const failed = results.find(result => !result.ok)
    if (failed) showActionFailed(t, failed.error)
  }
  showUndo(t, message, release)
  const timer = setTimeout(() => void send(false), UNDO_MS)
  held.add(send)
  window.addEventListener('pagehide', sendOnPageHide)
  document.addEventListener('visibilitychange', sendOnceHidden)
  void finishBeforeTeamsCloses(() => sendHeld())
}

// The Teams Store asks for an undo, and the homeserver gives back neither a
// deleted message nor a room left: the tab waits before it sends them
export async function undoable(
  t: Translate,
  message: string,
  action: Action
): Promise<Result<string>> {
  if (!isTeamsTab()) return await action(false)
  hold(t, message, [action])
  return DONE
}

export async function undoableAll(
  t: Translate,
  message: string,
  actions: readonly Action[]
): Promise<Result<string>[]> {
  if (!isTeamsTab()) {
    return await Promise.all(actions.map(action => action(false)))
  }
  hold(t, message, actions)
  return actions.map(() => DONE)
}
