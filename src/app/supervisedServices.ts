import { except } from '@/application/except'

import { type MatrixServices } from './matrixSession'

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
