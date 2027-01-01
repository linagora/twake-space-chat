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
  servicesOf: (userId: string) => MatrixServices
}

let shared: SharedSession | null | undefined
const MARK_ACTIVE_MS = 1000

export function connectSharedSession(): SharedSession | null {
  if (shared !== undefined) return shared
  if (typeof SharedWorker === 'undefined' || !('locks' in navigator)) {
    shared = null
    return shared
  }
  const worker = new SharedWorker(
    /* webpackChunkName: "matrix-worker" */
    new URL('./matrixWorker.ts', import.meta.url),
    { type: 'module', name: workerNameOf(readWorkerGeneration(localStorage)) }
  )
  worker.port.start()
  window.addEventListener('storage', event => {
    if (event.key === WORKER_GENERATION_KEY) reloadPage()
  })
  const tab: SharedSessionTab = {
    openSsoFallback: openSsoFallbackWindow,
    report: (error, context) => {
      reportDiagnostic(error, context)
      return Promise.resolve()
    },
    readStoreKey: device => readStoreKey(indexedDbSessionVault(), device),
    createStoreKey: device => createStoreKey(indexedDbSessionVault(), device)
  }
  const rpc = connectRpc<Record<string, unknown>>(worker.port, target =>
    target === 'tab' ? tab : undefined
  )
  const control = rpc.remote('control') as SharedSessionControl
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
