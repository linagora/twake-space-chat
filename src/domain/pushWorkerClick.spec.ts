import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import '../../public/push-display.js'

type Handler = (event: object) => void

interface Tab {
  url: string
  focused: boolean
  visibilityState: string
  postMessage: jest.Mock
  focus: jest.Mock
}

const source = readFileSync(join(__dirname, '../../public/push-sw.js'), 'utf8')

/** The worker as it is, with the browser around it standing in. */
function clickOn(
  tabs: Tab[],
  action: string,
  data: object
): Promise<{ steps: string[]; put: jest.Mock; message: unknown }> {
  const handlers = new Map<string, Handler>()
  const steps: string[] = []
  const put = jest.fn(() => {
    steps.push('kept')
    return Promise.resolve()
  })
  const self = {
    importScripts: () => undefined,
    readSealedSession: () => Promise.resolve(null),
    addEventListener: (type: string, handler: Handler) => {
      handlers.set(type, handler)
    },
    windowToOpen: (globalThis as typeof globalThis & { windowToOpen: unknown })
      .windowToOpen,
    clients: {
      matchAll: () => Promise.resolve(tabs),
      openWindow: (url: string) => {
        steps.push(`opened ${url}`)
        return Promise.resolve(null)
      }
    }
  }
  const caches = { open: () => Promise.resolve({ put }) }
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, no-new-func -- the worker has no module to import
  const run = new Function('self', 'caches', source) as (
    worker: object,
    store: object
  ) => void
  run(self, caches)
  const pending: Promise<unknown>[] = []
  handlers.get('notificationclick')?.({
    action,
    notification: { close: () => undefined, data },
    waitUntil: (promise: Promise<unknown>) => pending.push(promise)
  })
  return Promise.all(pending).then(() => ({
    steps,
    put,
    message: (
      tabs[0]?.postMessage.mock.calls as unknown[][] | undefined
    )?.[0]?.[0]
  }))
}

const aTab = (): Tab => ({
  url: 'https://chat.test/',
  focused: true,
  visibilityState: 'visible',
  postMessage: jest.fn(),
  focus: jest.fn(() => Promise.resolve())
})

const DATA = { roomId: '!a:t', userId: '@me:t' }

describe('a click on the notification of a ring', () => {
  it('every tab closed, its button is kept before the page opens', async () => {
    const { steps } = await clickOn([], 'answer', DATA)

    expect(steps).toEqual(['kept', 'opened /rooms/!a%3At?account=%40me%3At'])
  })

  it('never says it in the address, which anyone can send', async () => {
    const { steps } = await clickOn([], 'answer', DATA)

    expect(steps.join()).not.toContain('call=')
  })

  it('every tab closed, a click elsewhere only opens the room', async () => {
    const { steps, put } = await clickOn([], '', DATA)

    expect(put).not.toHaveBeenCalled()
    expect(steps).toEqual(['opened /rooms/!a%3At?account=%40me%3At'])
  })

  it('its other button keeps nothing, and answers nothing', async () => {
    const { put, message } = await clickOn([aTab()], 'decline', DATA)

    expect(put).not.toHaveBeenCalled()
    expect(message).toMatchObject({ isAnswer: false })
  })

  it('a tab open is told, and nothing stays behind', async () => {
    const { message, put } = await clickOn([aTab()], 'answer', DATA)

    expect(message).toEqual({
      type: 'twake-chat.open-room',
      roomId: '!a:t',
      userId: '@me:t',
      isAnswer: true
    })
    expect(put).not.toHaveBeenCalled()
  })
})
