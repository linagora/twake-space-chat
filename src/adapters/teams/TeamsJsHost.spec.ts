/** @jest-environment jsdom */
import type * as TeamsJsHost from './TeamsJsHost'

const TEAMS = 'https://teams.microsoft.com'
const ROOM = '!room:hs.test'
const CALLBACK = 'https://chat.test/embed/teams-callback?state=teams-1'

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

const argsOf = (calls: TeamsCall[], func: string): unknown[] | undefined =>
  calls.find(call => call.func === func)?.args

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
    [
      'the room a link names, and the language of Teams',
      { subEntityId: ROOM, locale: 'fr-fr' },
      { subPageId: ROOM, language: 'fr-fr' }
    ],
    [
      'no room when the tab opens by itself',
      { locale: 'en-us' },
      { subPageId: null, language: 'en-us' }
    ],
    [
      'nothing of a Teams that names no language',
      {},
      { subPageId: null, language: null }
    ]
  ])('reads %s', async (_what, context, expected) => {
    const { host } = await openedBy('content', { getContext: [context] })

    expect(await host.fetchOpening()).toEqual(expected)
  })

  it('asks for the token of the Teams user', async () => {
    const { host } = await openedBy('content', {
      'authentication.getAuthToken': [true, 'teams-token']
    })

    expect(await host.fetchTeamsToken()).toBe('teams-token')
  })

  it.each([TEAMS, 'https://teams.cloud.microsoft'])(
    'opens the sign-in page in a window of Teams, and reads its answer, at %s',
    async origin => {
      const { host, calls } = await openedBy(
        'content',
        { 'authentication.authenticate': [true, CALLBACK] },
        origin
      )
      const start = 'https://chat.test/embed/teams-start?to=x'

      expect(await host.openSignInWindow(start)).toBe(CALLBACK)
      expect(argsOf(calls, 'authentication.authenticate')?.[0]).toBe(start)
    }
  )

  it('makes Teams wait for what the tab has to finish before it closes it', async () => {
    const { host, calls } = await openedBy('content', {})
    const isReady = (): boolean => argsOf(calls, 'readyToUnload') !== undefined
    const settle = (): Promise<void> =>
      new Promise(resolve => setTimeout(resolve, 0))
    let finished: () => void = () => undefined
    await host.beforeTeamsCloses(
      () =>
        new Promise(resolve => {
          finished = resolve
        })
    )

    const closing = new MessageEvent('message', {
      origin: TEAMS,
      data: { func: 'beforeUnload', args: [] }
    })
    Object.defineProperty(closing, 'source', { value: window.parent })
    window.dispatchEvent(closing)
    await settle()
    expect(isReady()).toBe(false)

    finished()
    await settle()
    expect(isReady()).toBe(true)
  })
})

describe('what the sign-in window answers', () => {
  const APP_ID = '6f1b0c1e-0000-4000-8000-00000000000a'

  it.each([
    ['the app that opened it', { appId: APP_ID }, APP_ID],
    ['none when Teams names no app', {}, null]
  ])('reads %s', async (_what, context, expected) => {
    const { host } = await openedBy('authentication', { getContext: [context] })

    expect(await host.fetchAppId()).toBe(expected)
  })

  it('gives its address to Teams', async () => {
    const { host, calls } = await openedBy('authentication', {})
    await host.answerSignIn(CALLBACK)

    expect(argsOf(calls, 'authentication.authenticate.success')).toEqual([
      CALLBACK
    ])
  })

  it('gives the reason of a refusal', async () => {
    const { host, calls } = await openedBy('authentication', {})
    await host.refuseSignIn('sign-in-rejected')

    expect(argsOf(calls, 'authentication.authenticate.failure')).toEqual([
      'sign-in-rejected'
    ])
  })

  it('gives nothing to a page that is not Teams', async () => {
    const { host, calls } = await openedBy(
      'authentication',
      {},
      'https://elsewhere.test'
    )
    void host.answerSignIn(CALLBACK)
    await new Promise(resolve => setTimeout(resolve, 50))

    expect(calls.map(call => call.func)).toEqual(['initialize'])
    expect(JSON.stringify(calls)).not.toContain(CALLBACK)
  })
})
