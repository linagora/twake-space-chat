/** @jest-environment jsdom */
import type * as TeamsJsHost from './TeamsJsHost'

const TEAMS = 'https://teams.microsoft.com'
const ROOM = '!room:hs.test'

interface TeamsCall {
  id: number
  uuidAsString: string
  func: string
  args?: unknown[]
}

const ownParent = window.parent
const ownFetch = globalThis.fetch

// Teams, as TeamsJS sees it: a window that answers its messages
async function openedBy(
  frameContext: 'content' | 'authentication',
  answers: Record<string, unknown[]>,
  origin = TEAMS
): Promise<{ host: typeof TeamsJsHost; calls: TeamsCall[] }> {
  const runtime = JSON.stringify({ apiVersion: 4, supports: {} })
  const all: Record<string, unknown[]> = {
    initialize: [frameContext, 'web', runtime, '2.60.0'],
    ...answers
  }
  const calls: TeamsCall[] = []
  const teams = {
    postMessage: (call: TeamsCall): void => {
      calls.push(call)
      const args = all[call.func]
      if (!args) return
      const { id, uuidAsString } = call
      const event = new MessageEvent('message', {
        origin,
        data: { id, uuidAsString, args }
      })
      Object.defineProperty(event, 'source', { value: teams })
      window.dispatchEvent(event)
    }
  }
  Object.defineProperty(window, 'parent', { value: teams, configurable: true })
  jest.resetModules()
  return { host: await import('./TeamsJsHost'), calls }
}

beforeEach(() => {
  globalThis.fetch = jest.fn(() => Promise.reject(new Error('offline')))
})

afterEach(() => {
  globalThis.fetch = ownFetch
  Object.defineProperty(window, 'parent', {
    value: ownParent,
    configurable: true
  })
})

describe('what the tab asks Teams', () => {
  it.each([
    ['the room a link names', { subEntityId: ROOM }, ROOM],
    ['none when the tab opens by itself', {}, null]
  ])('reads %s', async (_what, context, expected) => {
    const { host } = await openedBy('content', { getContext: [context] })

    expect(await host.fetchSubPageId()).toBe(expected)
  })
})
