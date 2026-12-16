import {
  createStoreKey,
  indexedDbSessionVault,
  readStoreKey
} from '@/adapters/matrix/persistentSession'
import { randomId } from '@/domain/randomId'

import { reportDiagnostic } from './errorReporting'
import { type MatrixServices } from './matrixSession'
import {
  type SharedSessionControl,
  type SharedSessionTab
} from './matrixWorker'
import { reloadPage } from './reloadPage'
import { accountTarget, connectRpc } from './rpc'
import { openSsoFallbackWindow } from './ssoFallbackWindow'
import {
  readWorkerGeneration,
  WORKER_GENERATION_KEY,
  workerNameOf
} from './workerGeneration'

interface SharedSession {
  control: SharedSessionControl
  /** The ports of the client of an account; served once its session runs. */
  servicesOf: (userId: string) => MatrixServices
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
    { type: 'module', name: workerNameOf(readWorkerGeneration(localStorage)) }
  )
  worker.port.start()
  // Another tab moved to a new worker (issue #1210): follow it
  window.addEventListener('storage', event => {
    if (event.key === WORKER_GENERATION_KEY) reloadPage()
  })
  const tab: SharedSessionTab = {
    openSsoFallback: openSsoFallbackWindow,
    report: (error, context) => {
      reportDiagnostic(error, context)
      return Promise.resolve()
    },
    // The page keeps the CryptoKey of the vault, never the worker (D899)
    readStoreKey: device => readStoreKey(indexedDbSessionVault(), device),
    createStoreKey: device => createStoreKey(indexedDbSessionVault(), device)
  }
  const rpc = connectRpc<Record<string, unknown>>(worker.port, target =>
    target === 'tab' ? tab : undefined
  )
  const control = rpc.remote('control') as SharedSessionControl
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
  const tabLock = `twake-chat-tab:${randomId()}`
  void navigator.locks.request(tabLock, () => {
    void control.attach(tabLock)
    return new Promise<void>(() => undefined)
  })
  const ofAccount = new Map<string, MatrixServices>()
  shared = {
    control,
    servicesOf: userId => {
      let services = ofAccount.get(userId)
      if (!services) {
        const remote = <Name extends keyof MatrixServices>(
          name: Name
        ): MatrixServices[Name] =>
          rpc.remote(accountTarget(name, userId)) as MatrixServices[Name]
        // Every port: the compiler says when one is missing
        services = {
          chatRepository: remote('chatRepository'),
          timelines: remote('timelines'),
          messageSender: remote('messageSender'),
          scheduledMessages: remote('scheduledMessages'),
          driveSaves: remote('driveSaves'),
          notificationRules: remote('notificationRules'),
          accountPrefs: remote('accountPrefs'),
          roomList: remote('roomList'),
          roomManagement: remote('roomManagement'),
          encryption: remote('encryption'),
          verification: remote('verification'),
          searchIndex: remote('searchIndex'),
          serverSearch: remote('serverSearch'),
          calls: remote('calls'),
          presence: remote('presence'),
          polls: remote('polls'),
          forum: remote('forum'),
          ownProfile: remote('ownProfile'),
          consentStore: remote('consentStore'),
          pushPusher: remote('pushPusher'),
          assistantQuestions: remote('assistantQuestions'),
          session: remote('session')
        }
        ofAccount.set(userId, services)
      }
      return services
    }
  }
  return shared
}
