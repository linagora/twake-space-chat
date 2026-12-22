import { type MatrixServices } from './matrixSession'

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
      subscribe: () => () => undefined,
      subscribeFocus: () => () => undefined
    }),
    pushPusher: except(services.pushPusher, { save: done, remove: done }),
    calls: except(services.calls, {
      fetchRings: () => Promise.resolve([])
    })
  }
}
