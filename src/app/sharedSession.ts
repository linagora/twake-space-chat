import { type MatrixServices } from './matrixSession'
import {
  type SharedSessionControl,
  type SharedSessionTab
} from './matrixWorker'
import { connectRpc } from './rpc'
import { openSsoFallbackWindow } from './ssoFallbackWindow'

interface SharedSession {
  control: SharedSessionControl
  /** The ports of the client of the worker; served once a session runs. */
  services: MatrixServices
}

let shared: SharedSession | null | undefined
const MARK_ACTIVE_MS = 1000

/**
 * The Matrix client shared by the tabs of this browser (DECISION.md D19).
 * Null where the browser has no shared worker (Chrome on Android): the page
 * runs its own client then, and one tab owns the session.
 */
export function connectSharedSession(): SharedSession | null {
  if (shared !== undefined) return shared
  if (typeof SharedWorker === 'undefined' || !('locks' in navigator)) {
    shared = null
    return shared
  }
  const worker = new SharedWorker(
    new URL('./matrixWorker.ts', import.meta.url),
    { type: 'module', name: 'twake-chat' }
  )
  worker.port.start()
  const tab: SharedSessionTab = { openSsoFallback: openSsoFallbackWindow }
  const rpc = connectRpc<MatrixServices & { control: SharedSessionControl }>(
    worker.port,
    target => (target === 'tab' ? tab : undefined)
  )
  const control = rpc.remote('control')
  // Capture: a handler that stops the event must not hide the activity.
  // Once a second at most: typing a message is many keys
  let markedAt = 0
  for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(
      type,
      () => {
        if (Date.now() - markedAt < MARK_ACTIVE_MS) return
        markedAt = Date.now()
        void control.markActive()
      },
      { capture: true, passive: true }
    )
  }
  // Held as long as the page lives: the worker learns so that it closed
  const tabLock = `twake-chat-tab:${crypto.randomUUID()}`
  void navigator.locks.request(tabLock, () => {
    void control.attach(tabLock)
    return new Promise<void>(() => undefined)
  })
  shared = {
    control,
    services: {
      chatRepository: rpc.remote('chatRepository'),
      timelines: rpc.remote('timelines'),
      messageSender: rpc.remote('messageSender'),
      notificationRules: rpc.remote('notificationRules'),
      accountPrefs: rpc.remote('accountPrefs'),
      roomList: rpc.remote('roomList'),
      roomManagement: rpc.remote('roomManagement'),
      encryption: rpc.remote('encryption'),
      verification: rpc.remote('verification'),
      searchIndex: rpc.remote('searchIndex'),
      calls: rpc.remote('calls'),
      presence: rpc.remote('presence'),
      polls: rpc.remote('polls'),
      ownProfile: rpc.remote('ownProfile'),
      consentStore: rpc.remote('consentStore'),
      pushPusher: rpc.remote('pushPusher'),
      assistantQuestions: rpc.remote('assistantQuestions'),
      session: rpc.remote('session')
    }
  }
  return shared
}
