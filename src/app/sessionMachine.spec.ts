import {
  transition,
  type ReadyAccount,
  type SessionEffect,
  type SessionEvent,
  type SessionState
} from './sessionMachine'

const account = (userId: string): ReadyAccount => ({
  app: {} as ReadyAccount['app'],
  userId,
  homeserverUrl: 'https://hs.test',
  accountKey: userId,
  platform: null
})

const ready = (
  ids: string[],
  activeUserId: string,
  endedUserId: string | null = null
): SessionState => ({
  status: 'ready',
  accounts: ids.map(account),
  activeUserId,
  endedUserId
})

const loading: SessionState = { status: 'loading', homeserverUrl: '' }

const ended = (
  reason: 'taken-over' | 'soft' | 'hard' | 'signed-out',
  over: { isLeaving?: boolean; isRunning?: boolean } = {}
): SessionEvent => ({
  type: 'session-ended',
  reason,
  isLeaving: false,
  isRunning: true,
  ...over
})

const forgotten = (
  reason: 'soft' | 'hard' | 'signed-out',
  over: Partial<Extract<SessionEvent, { type: 'account-forgotten' }>> = {}
): SessionEvent => ({
  type: 'account-forgotten',
  reason,
  othersStay: false,
  isEmbedded: false,
  isConfiguredServer: true,
  userId: '@a:hs.test',
  isSupervised: false,
  ...over
})

const empty = (
  over: Partial<Extract<SessionEvent, { type: 'bootstrap-empty' }>> = {}
): SessionEvent => ({
  type: 'bootstrap-empty',
  isEmbedded: false,
  hasSessionEndedFlag: false,
  hasNoAutoSignInFlag: false,
  hasDevice: false,
  lastUserId: '@a:hs.test',
  homeserverUrl: 'https://hs.test',
  ...over
})

const flag = (f: 'session-ended' | 'no-auto-sign-in'): SessionEffect => ({
  kind: 'set-flag',
  flag: f
})

describe('transition: end of a session', () => {
  const state = ready(['@a:hs.test', '@b:hs.test'], '@a:hs.test')
  const cases: [string, SessionEvent, SessionEffect[]][] = [
    [
      'taken over reloads, even when leaving',
      ended('taken-over', { isLeaving: true }),
      [{ kind: 'reload' }]
    ],
    [
      'taken over of an account gone reloads',
      ended('taken-over', { isRunning: false }),
      [{ kind: 'reload' }]
    ],
    [
      'leaving: the sign-out chose already',
      ended('hard', { isLeaving: true }),
      []
    ],
    [
      'already gone: the worker tells twice',
      ended('soft', { isRunning: false }),
      []
    ],
    [
      'soft keeps the device',
      ended('soft'),
      [{ kind: 'forget-account', keepDevice: true }]
    ],
    [
      'hard forgets the device',
      ended('hard'),
      [{ kind: 'forget-account', keepDevice: false }]
    ],
    [
      'signed-out forgets the device',
      ended('signed-out'),
      [{ kind: 'forget-account', keepDevice: false }]
    ],
    [
      'soft, others stay: dropped as ended',
      forgotten('soft', { othersStay: true }),
      [{ kind: 'drop-account', reason: 'ended' }]
    ],
    [
      'hard, others stay: dropped as ended',
      forgotten('hard', { othersStay: true }),
      [{ kind: 'drop-account', reason: 'ended' }]
    ],
    [
      'soft, others stay, supervised: dropped without a notice',
      forgotten('soft', { othersStay: true, isSupervised: true }),
      [{ kind: 'drop-account', reason: 'signed-out' }]
    ],
    [
      'hard, others stay, supervised: dropped without a notice',
      forgotten('hard', { othersStay: true, isSupervised: true }),
      [{ kind: 'drop-account', reason: 'signed-out' }]
    ],
    [
      'hard, others stay, not supervised: still dropped as ended',
      forgotten('hard', { othersStay: true, isSupervised: false }),
      [{ kind: 'drop-account', reason: 'ended' }]
    ],
    [
      'signed-out, others stay (account 2 signed out, account 1 on screen)',
      forgotten('signed-out', { othersStay: true }),
      [{ kind: 'drop-account', reason: 'signed-out' }]
    ],
    [
      'soft, last, standalone, configured server: SSO again',
      forgotten('soft'),
      [{ kind: 'redirect-sso', userId: '@a:hs.test' }]
    ],
    [
      'soft, last, standalone, other server: home',
      forgotten('soft', { isConfiguredServer: false }),
      [{ kind: 'go-home' }]
    ],
    [
      'soft, last, embedded: reload',
      forgotten('soft', { isEmbedded: true }),
      [{ kind: 'reload' }]
    ],
    [
      'hard, last, standalone',
      forgotten('hard'),
      [flag('session-ended'), flag('no-auto-sign-in'), { kind: 'go-home' }]
    ],
    [
      'hard, last, embedded',
      forgotten('hard', { isEmbedded: true }),
      [flag('session-ended'), flag('no-auto-sign-in'), { kind: 'reload' }]
    ],
    [
      'signed-out, last, standalone',
      forgotten('signed-out'),
      [flag('no-auto-sign-in'), { kind: 'go-home' }]
    ],
    [
      'signed-out, last, embedded',
      forgotten('signed-out', { isEmbedded: true }),
      [flag('no-auto-sign-in'), { kind: 'reload' }]
    ]
  ]
  it.each(cases)('%s', (_name, event, effects) => {
    const result = transition(state, event)
    expect(result.effects).toEqual(effects)
    expect(result.state).toBe(state)
  })
})

describe('transition: account dropped', () => {
  it('moves the active account to the first left and says why', () => {
    const state = ready(
      ['@a:hs.test', '@b:hs.test', '@c:hs.test'],
      '@a:hs.test'
    )
    const next = transition(state, {
      type: 'account-dropped',
      userId: '@a:hs.test',
      reason: 'ended'
    }).state
    expect(next).toMatchObject({
      activeUserId: '@b:hs.test',
      endedUserId: '@a:hs.test'
    })
    expect(next.status === 'ready' && next.accounts.map(a => a.userId)).toEqual(
      ['@b:hs.test', '@c:hs.test']
    )
  })

  it('keeps account 1 on screen when account 2 is signed out by the server', () => {
    const state = ready(['@a:hs.test', '@b:hs.test'], '@a:hs.test')
    const next = transition(state, {
      type: 'account-dropped',
      userId: '@b:hs.test',
      reason: 'signed-out'
    }).state
    expect(next).toMatchObject({
      activeUserId: '@a:hs.test',
      endedUserId: null
    })
    expect(next.status === 'ready' && next.accounts).toHaveLength(1)
  })

  it('keeps the earlier notice when an account signs out', () => {
    const state = ready(
      ['@a:hs.test', '@b:hs.test'],
      '@a:hs.test',
      '@x:hs.test'
    )
    const next = transition(state, {
      type: 'account-dropped',
      userId: '@b:hs.test',
      reason: 'signed-out'
    }).state
    expect(next).toMatchObject({ endedUserId: '@x:hs.test' })
  })

  it('never empties the page, and ignores a state that is not ready', () => {
    const one = ready(['@a:hs.test'], '@a:hs.test')
    const drop = (userId: string, state: SessionState): SessionState =>
      transition(state, { type: 'account-dropped', userId, reason: 'ended' })
        .state
    expect(drop('@a:hs.test', one)).toBe(one)
    expect(drop('@a:hs.test', loading)).toBe(loading)
  })
})

describe('transition: user signs out', () => {
  it.each([
    [false, false, []],
    [true, false, [flag('no-auto-sign-in'), { kind: 'go-home' }]],
    [true, true, [flag('no-auto-sign-in'), { kind: 'reload' }]]
  ] as [boolean, boolean, SessionEffect[]][])(
    'last %s, embedded %s',
    (isLast, isEmbedded, effects) => {
      expect(
        transition(loading, { type: 'user-signed-out', isLast, isEmbedded })
          .effects
      ).toEqual(effects)
    }
  )
})

describe('transition: bootstrap without an account', () => {
  const signedOut = { status: 'signed-out', error: null }
  const sessionEnded = { status: 'signed-out', error: 'session-ended' }
  const clear: SessionEffect = { kind: 'clear-flag', flag: 'session-ended' }
  const cases: [string, SessionEvent, SessionState, SessionEffect[]][] = [
    [
      'standalone, nothing known: straight to the SSO, no welcome page',
      empty({ hasDevice: false, lastUserId: null }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'redirect-sso', userId: null }]
    ],
    [
      'standalone, a user known but no device: straight to the SSO',
      empty({ hasDevice: false }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'redirect-sso', userId: '@a:hs.test' }]
    ],
    [
      'standalone, device known: SSO signs back in',
      empty({ hasDevice: true }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'redirect-sso', userId: '@a:hs.test' }]
    ],
    [
      'standalone, device known, no user known',
      empty({ hasDevice: true, lastUserId: null }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'redirect-sso', userId: null }]
    ],
    [
      'standalone, signed out on purpose, no device: the page shows, no loop',
      empty({ hasNoAutoSignInFlag: true }),
      signedOut as SessionState,
      []
    ],
    [
      'standalone, device known but sign-in paused',
      empty({ hasDevice: true, hasNoAutoSignInFlag: true }),
      signedOut as SessionState,
      []
    ],
    [
      'standalone, session ended, no device: the page says why, no redirect',
      empty({ hasSessionEndedFlag: true }),
      sessionEnded as SessionState,
      [clear]
    ],
    [
      'standalone, ended and paused with a device',
      empty({
        hasDevice: true,
        hasNoAutoSignInFlag: true,
        hasSessionEndedFlag: true
      }),
      sessionEnded as SessionState,
      [clear]
    ],
    [
      'standalone, ended with a device and no pause: SSO first',
      empty({ hasDevice: true, hasSessionEndedFlag: true }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'redirect-sso', userId: '@a:hs.test' }]
    ],
    [
      'embedded, nothing known: silent sign-in',
      empty({ isEmbedded: true }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'silent-sign-in' }]
    ],
    [
      'embedded, a device known: still the silent sign-in, never the redirect',
      empty({ isEmbedded: true, hasDevice: true }),
      { status: 'loading', homeserverUrl: 'https://hs.test' },
      [{ kind: 'silent-sign-in' }]
    ],
    [
      'embedded, session ended',
      empty({ isEmbedded: true, hasSessionEndedFlag: true }),
      sessionEnded as SessionState,
      [clear]
    ],
    [
      'embedded, sign-in paused',
      empty({ isEmbedded: true, hasNoAutoSignInFlag: true }),
      signedOut as SessionState,
      []
    ],
    [
      'embedded, ended and paused: the end shows',
      empty({
        isEmbedded: true,
        hasSessionEndedFlag: true,
        hasNoAutoSignInFlag: true
      }),
      sessionEnded as SessionState,
      [clear]
    ]
  ]
  it.each(cases)('%s', (_name, event, state, effects) => {
    const result = transition(loading, event)
    expect(result.state).toEqual(state)
    expect(result.effects).toEqual(effects)
  })
})

const send = (
  state: SessionState,
  event: object
): ReturnType<typeof transition> => transition(state, event as SessionEvent)

const signedOutState: SessionState = { status: 'signed-out', error: null }
const clearPause: SessionEffect = {
  kind: 'clear-flag',
  flag: 'no-auto-sign-in'
}

describe('transition: sign-in started', () => {
  const started = (isEmbedded: boolean): object => ({
    type: 'sign-in-started',
    isEmbedded
  })
  it('standalone: lifts the pause and goes to the SSO, the page stays', () => {
    const result = send(signedOutState, started(false))
    expect(result.state).toEqual(signedOutState)
    expect(result.effects).toEqual([
      clearPause,
      { kind: 'redirect-sso', userId: null }
    ])
  })
  it('in Twake Space: lifts the pause and opens the popup, from the click', () => {
    const result = send(signedOutState, started(true))
    expect(result.state).toEqual(signedOutState)
    expect(result.effects).toEqual([clearPause, { kind: 'open-sign-in-popup' }])
  })
  it.each<[string, SessionState]>([
    ['loading', loading],
    ['ready', ready(['@a:hs.test'], '@a:hs.test')],
    ['other-tab', { status: 'other-tab' }]
  ])('is ignored while %s: one sign-in at a time', (_n, state) => {
    const result = send(state, started(false))
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([])
  })
})

describe('transition: sign-in succeeded', () => {
  const succeeded = (ids: string[], activeUserId: string): object => ({
    type: 'sign-in-succeeded',
    accounts: ids.map(account),
    activeUserId
  })
  it.each([
    ['loading', loading],
    ['signed-out', signedOutState]
  ])('from %s: the accounts show, the new one on screen', (_n, state) => {
    const result = send(
      state,
      succeeded(['@b:hs.test', '@a:hs.test'], '@a:hs.test')
    )
    expect(result.state).toEqual(
      ready(['@b:hs.test', '@a:hs.test'], '@a:hs.test')
    )
    expect(result.effects).toEqual([])
  })
  it('from ready (adding an account): appended in order, put on screen, ended notice cleared', () => {
    const state = ready(['@a:hs.test'], '@a:hs.test', '@z:hs.test')
    const result = send(state, succeeded(['@b:hs.test'], '@b:hs.test'))
    expect(result.state).toEqual(
      ready(['@a:hs.test', '@b:hs.test'], '@b:hs.test')
    )
  })
  it('never lists one user twice: signing in an account already there keeps one', () => {
    const state = ready(['@a:hs.test', '@b:hs.test'], '@a:hs.test')
    const result = send(state, succeeded(['@b:hs.test'], '@b:hs.test'))
    expect(result.state).toEqual(
      ready(['@a:hs.test', '@b:hs.test'], '@b:hs.test')
    )
  })
})

describe('transition: sign-in failed', () => {
  const failed = (error: string | null): object => ({
    type: 'sign-in-failed',
    error
  })
  it.each([
    ['loading', loading],
    ['signed-out', signedOutState]
  ])('from %s: back to sign-in with the reason', (_n, state) => {
    const result = send(state, failed('chat_start_failed'))
    expect(result.state).toEqual({
      status: 'signed-out',
      error: 'chat_start_failed'
    })
    expect(result.effects).toEqual([])
  })
  it('without a reason (no login token): signed out, no error', () => {
    expect(send(loading, failed(null)).state).toEqual(signedOutState)
  })
  it('from ready (adding an account failed): the accounts stay as they were', () => {
    const state = ready(['@a:hs.test', '@b:hs.test'], '@b:hs.test')
    const result = send(state, failed('account_mismatch'))
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([])
  })
})

describe('transition: switch to an account', () => {
  const state = ready(['@a:hs.test', '@b:hs.test'], '@a:hs.test', '@a:hs.test')
  const to = (userId: string, over: object = {}): object => ({
    type: 'switch-account',
    userId,
    path: '/',
    isRunning: true,
    isLeaving: false,
    ...over
  })
  it('running: on screen, ended notice cleared, calls of the others left, saved, router at the path', () => {
    const result = send(state, to('@b:hs.test', { path: '/rooms/!r:hs.test' }))
    expect(result.state).toEqual(
      ready(['@a:hs.test', '@b:hs.test'], '@b:hs.test')
    )
    expect(result.effects).toEqual([
      { kind: 'leave-calls-of-others', userId: '@b:hs.test' },
      { kind: 'save-active-account', userId: '@b:hs.test' },
      { kind: 'navigate', path: '/rooms/!r:hs.test' }
    ])
  })
  it('not running (not in the page): nothing changes', () => {
    const result = send(state, to('@b:hs.test', { isRunning: false }))
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([])
  })
  it('an account of no list: nothing changes', () => {
    const result = send(state, to('@x:hs.test'))
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([])
  })
  it('being left: leaving wins, the user stays where they are', () => {
    const result = send(state, to('@b:hs.test', { isLeaving: true }))
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([])
  })
})

describe('transition: start of an account joined from another tab', () => {
  const state = ready(['@a:hs.test'], '@a:hs.test')
  const request = (over: object = {}): object => ({
    type: 'start-requested',
    userId: '@b:hs.test',
    isEmbedded: false,
    isAlreadyStarted: false,
    isStarting: false,
    isLeaving: false,
    count: 1,
    ...over
  })
  it('a new account of the browser starts, once', () => {
    const result = send(state, request())
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([
      { kind: 'start-account', userId: '@b:hs.test' }
    ])
  })
  it.each([
    ['already starting (never two starts of one user)', { isStarting: true }],
    ['already running', { isAlreadyStarted: true }],
    ['being left (leaving wins)', { isLeaving: true }],
    ['in Twake Space (one account)', { isEmbedded: true }],
    ['the limit of 5 accounts reached', { count: 5 }],
    ['more than the limit (6 accounts)', { count: 6 }],
    [
      'every guard at once',
      {
        isStarting: true,
        isAlreadyStarted: true,
        isLeaving: true,
        isEmbedded: true,
        count: 5
      }
    ]
  ])('%s: no start', (_n, over) => {
    expect(send(state, request(over)).effects).toEqual([])
  })
  it.each([0, 1, 4])('with %i accounts already, one more starts', count => {
    expect(send(state, request({ count })).effects).toEqual([
      { kind: 'start-account', userId: '@b:hs.test' }
    ])
  })
})

describe('transition: unknown event', () => {
  it.each([
    ['ready', ready(['@a:hs.test'], '@a:hs.test')],
    ['loading', loading],
    ['signed-out', signedOutState]
  ])('keeps the %s state and asks for nothing', (_n, state) => {
    const result = send(state, { type: 'nobody-knows' })
    expect(result.state).toBe(state)
    expect(result.effects).toEqual([])
  })
})

describe('transition: the browser closed the keys store', () => {
  const state = ready(['@a:hs.test', '@b:hs.test'], '@a:hs.test')
  const closed = (facts: {
    isInCall: boolean
    hasReloaded: boolean
  }): SessionEvent =>
    ({
      type: 'session-ended',
      reason: 'store-closed',
      isLeaving: false,
      isRunning: true,
      ...facts
    }) as never
  const cases: [string, SessionEvent, unknown[]][] = [
    [
      'reloads the page',
      closed({ isInCall: false, hasReloaded: false }),
      [{ kind: 'reload' }]
    ],
    [
      'during a call of the tab: reloads once the call is over',
      closed({ isInCall: true, hasReloaded: false }),
      [{ kind: 'reload-after-call' }]
    ],
    [
      'already reloaded for it a moment ago: the page stays',
      closed({ isInCall: false, hasReloaded: true }),
      []
    ],
    [
      'already reloaded for it a moment ago, during a call: the page stays',
      closed({ isInCall: true, hasReloaded: true }),
      []
    ]
  ]
  it.each(cases)('%s', (_name, event, effects) => {
    const result = transition(state, event)
    expect(result.effects).toEqual(effects)
    expect(result.state).toBe(state)
  })
})
