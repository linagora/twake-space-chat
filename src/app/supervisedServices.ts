import { type MatrixServices } from './matrixSession'

/**
 * Lets a port answer as itself except for `overrides`. A Proxy rather than a
 * copy: the ports are classes with `#private` fields, which a copy of the
 * object could not reach, so each method is bound to the real instance.
 */
function except<T extends object>(target: T, overrides: Partial<T>): T {
  return new Proxy(target, {
    get(_target, key) {
      if (key in overrides) return overrides[key as keyof T]
      const value: unknown = Reflect.get(target, key, target)
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value
    }
  })
}

const done = (): Promise<void> => Promise.resolve()

/**
 * The services of a supervised bot account (D944), read only: whatever the
 * screens or the use cases ask, the account sends no read receipt, no typing
 * notice, no presence, registers no web push and never rings. Reads pass.
 *
 * Used by: startMatrixServices, when the credentials are supervised.
 */
export function quietServices<
  T extends Pick<
    MatrixServices,
    'chatRepository' | 'timelines' | 'presence' | 'pushPusher' | 'calls'
  >
>(services: T): T {
  return {
    ...services,
    chatRepository: except(services.chatRepository, {
      saveReadReceipts: () => Promise.resolve({ ok: true })
    }),
    timelines: except(services.timelines, { saveTyping: done }),
    presence: except(services.presence, {
      saveStatus: () => Promise.resolve({ ok: true }),
      savePreset: () => Promise.resolve({ ok: true }),
      syncDoNotDisturb: done,
      // The loop behind `subscribe` also keeps the account online: a reader
      // of the bot sees the people shown at their last known state
      subscribe: () => () => undefined,
      subscribeFocus: () => () => undefined
    }),
    pushPusher: except(services.pushPusher, { save: done, remove: done }),
    calls: except(services.calls, {
      fetchRings: () => Promise.resolve([])
    })
  }
}
