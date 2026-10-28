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
    // After the forgetting: another account stays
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
      'signed-out, others stay (account 2 signed out, account 1 on screen)',
      forgotten('signed-out', { othersStay: true }),
      [{ kind: 'drop-account', reason: 'signed-out' }]
    ],
    // The last account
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
    ['standalone, nothing known', empty(), signedOut as SessionState, []],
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
      'standalone, device known but sign-in paused',
      empty({ hasDevice: true, hasNoAutoSignInFlag: true }),
      signedOut as SessionState,
      []
    ],
    [
      'standalone, session ended',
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
