import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const limited = (retryAfterMs = 1): MatrixError =>
  new MatrixError(
    { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: retryAfterMs },
    429
  )

interface Sent {
  presence: string
  status_msg: string
}

/**
 * A client whose setPresence answers `outcomes` in turn (an error rejects),
 * then works; it records every body. The server says `serverStatus`.
 */
function fakeClient(
  outcomes: (MatrixError | 'ok')[],
  serverStatus = 'Server'
): { presence: MatrixPresence; sent: Sent[] } {
  const sent: Sent[] = []
  // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
  const client = {
    getUserId: () => '@me:x',
    getPresence: () => Promise.resolve({ status_msg: serverStatus }),
    setPresence: (body: Sent) => {
      sent.push(body)
      const outcome = outcomes[sent.length - 1] ?? 'ok'
      return outcome === 'ok' ? Promise.resolve() : Promise.reject(outcome)
    }
  } as unknown as MatrixClient
  return { presence: new MatrixPresence(client), sent }
}

/** What a watch call takes (D761); typed here until the port says it. */
type Show = (userId: string, options?: { priority?: boolean }) => () => void

/** The person is watched by a screen that marks them as priority (D761). */
function showPriority(presence: MatrixPresence, userId: string): () => void {
  const show: Show = presence.subscribeShown.bind(presence)
  return show(userId, { priority: true })
}

interface Polled {
  presence: MatrixPresence
  /** Another session of the same account on the same server (a 2nd browser). */
  otherSession: () => MatrixPresence
  /** The status_msg of each person on the server. */
  statuses: Map<string, string>
  /** How many GETs of the presence of that person so far. */
  reads: (userId: string) => number
  /** Every PUT of the own presence. */
  sent: Sent[]
  /** The GETs not answered yet (`held` only), the oldest first. */
  waiting: { userId: string; answer: () => void }[]
}

/**
 * A server that counts the GETs of each person and keeps every PUT. As
 * Synapse does, a PUT rewrites the status_msg of the user. `held`: a GET
 * answers only when the test says so.
 */
function polledServer(options: { me?: string; held?: boolean } = {}): Polled {
  const reads = new Map<string, number>()
  const statuses = new Map<string, string>()
  const sent: Sent[] = []
  const waiting: Polled['waiting'] = []
  const me = options.me ?? null
  // No /sync in the stub: a second one would take the to-device messages
  // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
  const client = {
    getUserId: () => me,
    getPresence: (userId: string) => {
      reads.set(userId, (reads.get(userId) ?? 0) + 1)
      const content = (): { status_msg: string } => ({
        status_msg: statuses.get(userId) ?? ''
      })
      if (!options.held) return Promise.resolve(content())
      return new Promise(resolve => {
        const entry = {
          userId,
          answer: (): void => {
            waiting.splice(waiting.indexOf(entry), 1)
            resolve(content())
          }
        }
        waiting.push(entry)
      })
    },
    setPresence: (body: Sent) => {
      sent.push(body)
      if (me !== null) statuses.set(me, body.status_msg)
      return Promise.resolve()
    }
  } as unknown as MatrixClient
  return {
    presence: new MatrixPresence(client),
    otherSession: () => new MatrixPresence(client),
    statuses,
    reads: userId => reads.get(userId) ?? 0,
    sent,
    waiting
  }
}

const BOB = '@bob:localhost'
const CAROL = '@carol:localhost'
const OWN = '@me:x'
const SECOND = 1000
const MINUTE = 60 * SECOND

// #1255: a rate-limited status is taken as saved at once and sent again in
// the background; the screen never waits for retry_after.
describe('MatrixPresence.saveStatus, rate limit (#1255)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('answers ok at once on a 429 and sends the status again in the background', async () => {
    const { presence, sent } = fakeClient([limited(5000)])

    expect(await presence.saveStatus('Away')).toEqual({ ok: true })
    expect(sent).toHaveLength(1)

    await jest.advanceTimersByTimeAsync(5000)
    expect(sent.map(body => body.status_msg)).toEqual(['Away', 'Away'])
  })

  it('never waits more than 10 s between two tries', async () => {
    const { presence, sent } = fakeClient([limited(600_000)])
    await presence.saveStatus('Away')

    await jest.advanceTimersByTimeAsync(9_000)
    expect(sent).toHaveLength(1)
    await jest.advanceTimersByTimeAsync(1_000)
    expect(sent).toHaveLength(2)
  })

  it('tries 3 more times in the background, then tells the status of the server', async () => {
    const { presence, sent } = fakeClient([
      limited(),
      limited(),
      limited(),
      limited()
    ])
    const heard: unknown[][] = []
    const stop = presence.subscribe((userId, status) => {
      heard.push([userId, status])
    })
    // The keep-online PUT of the subscription is not the save
    await jest.advanceTimersByTimeAsync(0)
    sent.length = 0
    await presence.saveStatus('Away')

    await jest.advanceTimersByTimeAsync(5_000)

    expect(sent).toHaveLength(4)
    expect(heard).toContainEqual(['@me:x', 'Server'])
    stop()
  })

  it('does not say a refusal other than a rate limit was saved', async () => {
    const { presence } = fakeClient([
      new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
    ])

    expect((await presence.saveStatus('Away')).ok).toBe(false)
  })

  it('keeps the waiting status when the user is said online again', async () => {
    const { presence, sent } = fakeClient([limited(5000)], 'Old')
    await presence.saveStatus('Pending')
    sent.length = 0

    const stop = presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(0)

    expect(sent.map(body => body.status_msg)).toEqual(['Pending'])
    stop()
  })

  it('sends a newer status in place of the one waiting', async () => {
    const { presence, sent } = fakeClient([limited(5000), 'ok'])
    await presence.saveStatus('First')
    await presence.saveStatus('Second')

    await jest.advanceTimersByTimeAsync(20_000)

    expect(sent.map(body => body.status_msg)).toEqual(['First', 'Second'])
  })

  it('sends the status_msg on every PUT, an empty one to clear it', async () => {
    const { presence, sent } = fakeClient([limited(1000)])
    await presence.saveStatus(null)
    await jest.advanceTimersByTimeAsync(1000)

    expect(sent.map(body => body.status_msg)).toEqual(['', ''])
  })
})

describe('MatrixPresence presets', () => {
  it('puts the presence of the preset, and keeps the status', async () => {
    const sent: unknown[] = []
    // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
    const client = {
      getUserId: () => '@me:x',
      getPresence: () => Promise.resolve({ status_msg: 'Lunch' }),
      setPresence: (body: unknown) => {
        sent.push(body)
        return Promise.resolve()
      }
    } as unknown as MatrixClient
    const presence = new MatrixPresence(client)

    await presence.savePreset('dnd')
    await presence.savePreset('offline')
    await presence.saveStatus('Back', 'away')
    await presence.saveStatus('Later')

    expect(sent).toEqual([
      { presence: 'unavailable', status_msg: 'Lunch' },
      { presence: 'offline', status_msg: 'Lunch' },
      { presence: 'unavailable', status_msg: 'Back' },
      { presence: 'unavailable', status_msg: 'Later' }
    ])
  })
})

describe('MatrixPresence.subscribe', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  /** Someone listens, in a tab that has the focus unless said. */
  function watching(
    server: Polled,
    hasFocus = true
  ): { heard: unknown[][]; focus: () => () => void } {
    const heard: unknown[][] = []
    server.presence.subscribe((userId, status, state) => {
      heard.push([userId, status, state])
    })
    const focus = (): (() => void) => server.presence.subscribeFocus()
    if (hasFocus) focus()
    return { heard, focus }
  }

  it('reads again the statuses shown, and tells only their changes, without a /sync', async () => {
    const server = polledServer()
    server.statuses.set(BOB, 'Away')
    const { heard } = watching(server)
    server.presence.subscribeShown(BOB)

    expect(await server.presence.fetchStatus(BOB)).toBe('Away')
    await jest.advanceTimersByTimeAsync(MINUTE)
    expect(server.reads(BOB)).toBeGreaterThan(1)
    expect(heard).toEqual([])

    server.statuses.set(BOB, 'Back')
    await jest.advanceTimersByTimeAsync(MINUTE)
    expect(heard).toEqual([
      [
        BOB,
        'Back',
        {
          isOnline: false,
          isAway: false,
          lastActiveAt: null,
          isDoNotDisturb: false
        }
      ]
    ])
  })

  it('reads again only the people still shown somewhere', async () => {
    const server = polledServer()
    watching(server)
    const unshowBob = server.presence.subscribeShown(BOB)
    const unshowBobAgain = server.presence.subscribeShown(BOB)
    await server.presence.fetchStatus(BOB)
    // Read once but never shown: never read again
    await server.presence.fetchStatus(CAROL)

    await jest.advanceTimersByTimeAsync(2 * MINUTE)
    const withTwoScreens = server.reads(BOB)
    expect(withTwoScreens).toBeGreaterThan(1)
    expect(server.reads(CAROL)).toBe(1)

    unshowBob()
    await jest.advanceTimersByTimeAsync(2 * MINUTE)
    const withOneScreen = server.reads(BOB)
    expect(withOneScreen).toBeGreaterThan(withTwoScreens)

    unshowBobAgain()
    await jest.advanceTimersByTimeAsync(5 * MINUTE)
    expect(server.reads(BOB)).toBe(withOneScreen)
  })

  // #1297, D761 (updates D474): 8 people watched, not 20
  it('reads the eight people shown last, someone shown again among them', async () => {
    const server = polledServer()
    watching(server)
    server.presence.subscribeShown(BOB)
    for (let i = 0; i < 8; i += 1) {
      server.presence.subscribeShown(`@user${String(i)}:localhost`)
    }
    server.presence.subscribeShown(BOB)

    await jest.advanceTimersByTimeAsync(2 * MINUTE)

    expect(server.reads(BOB)).toBeGreaterThan(0)
    expect(server.reads('@user1:localhost')).toBeGreaterThan(0)
    expect(server.reads('@user7:localhost')).toBeGreaterThan(0)
    // The ninth, counting from the last shown: not watched
    expect(server.reads('@user0:localhost')).toBe(0)
  })

  // #1297, D761: the screen read Bob when it showed him; the poll comes back
  // a minute later, not every 15 s
  it('reads a person shown once a minute at most, with the focus', async () => {
    const server = polledServer()
    watching(server)
    server.presence.subscribeShown(BOB)
    await server.presence.fetchStatus(BOB)

    await jest.advanceTimersByTimeAsync(59 * SECOND)
    expect(server.reads(BOB)).toBe(1)

    // One tick of slack: read again within the next 15 s
    await jest.advanceTimersByTimeAsync(16 * SECOND)
    expect(server.reads(BOB)).toBe(2)

    await jest.advanceTimersByTimeAsync(9 * MINUTE)
    const polls = server.reads(BOB) - 1
    expect(polls).toBeLessThanOrEqual(10)
    expect(polls).toBeGreaterThanOrEqual(8)
  })

  it('reads a priority person every 15 s, with the focus', async () => {
    const server = polledServer()
    watching(server)
    showPriority(server.presence, BOB)
    await server.presence.fetchStatus(BOB)

    await jest.advanceTimersByTimeAsync(MINUTE)

    expect(server.reads(BOB) - 1).toBe(4)
  })

  it('keeps a person priority only while one of their screens asks for it', async () => {
    const server = polledServer()
    watching(server)
    server.presence.subscribeShown(BOB)
    const unshowPriority = showPriority(server.presence, BOB)
    await server.presence.fetchStatus(BOB)

    await jest.advanceTimersByTimeAsync(MINUTE)
    const asPriority = server.reads(BOB)
    expect(asPriority - 1).toBe(4)

    // Read at the minute: the plain watch left reads no sooner than a minute on
    unshowPriority()
    await jest.advanceTimersByTimeAsync(45 * SECOND)
    expect(server.reads(BOB)).toBe(asPriority)
    await jest.advanceTimersByTimeAsync(30 * SECOND)
    expect(server.reads(BOB)).toBe(asPriority + 1)
  })

  it('skips at the tick a priority person a screen read less than 15 s ago', async () => {
    const server = polledServer()
    watching(server)
    showPriority(server.presence, BOB)

    await jest.advanceTimersByTimeAsync(10 * SECOND)
    await server.presence.fetchPresence(BOB)
    // The tick of the 15th second: read 5 s ago
    await jest.advanceTimersByTimeAsync(5 * SECOND)
    expect(server.reads(BOB)).toBe(1)

    await jest.advanceTimersByTimeAsync(15 * SECOND)
    expect(server.reads(BOB)).toBe(2)
  })

  it('skips at the tick a person a screen read less than a minute ago', async () => {
    const server = polledServer()
    watching(server)
    server.presence.subscribeShown(BOB)
    await server.presence.fetchStatus(BOB)

    await jest.advanceTimersByTimeAsync(50 * SECOND)
    await server.presence.fetchPresence(BOB)
    // Read at the 50th second: nothing before the 110th
    await jest.advanceTimersByTimeAsync(55 * SECOND)
    expect(server.reads(BOB)).toBe(2)

    await jest.advanceTimersByTimeAsync(30 * SECOND)
    expect(server.reads(BOB)).toBe(3)
  })

  // #1297, D761: neither all at once nor one after the other
  it('reads three people at a time, a slow answer holding back no one else', async () => {
    const server = polledServer({ held: true })
    watching(server)
    const people = Array.from(
      { length: 8 },
      (_, i) => `@user${String(i)}:localhost`
    )
    for (const userId of people) server.presence.subscribeShown(userId)

    await jest.advanceTimersByTimeAsync(2 * MINUTE)
    expect(server.waiting).toHaveLength(3)

    // The first two never answer; the others are read one by one beside them
    const slow = server.waiting.slice(0, 2)
    for (let answered = 0; answered < 6; answered += 1) {
      expect(server.waiting).toHaveLength(3)
      server.waiting.find(read => !slow.includes(read))?.answer()
      await jest.advanceTimersByTimeAsync(0)
    }

    expect(server.waiting).toEqual(slow)
    expect(people.map(server.reads)).toEqual(people.map(() => 1))
  })

  it('reads every minute while no tab has the focus, a priority person too', async () => {
    const server = polledServer()
    const { focus } = watching(server, false)
    showPriority(server.presence, BOB)

    await jest.advanceTimersByTimeAsync(MINUTE)
    expect(server.reads(BOB)).toBe(1)
    await jest.advanceTimersByTimeAsync(4 * MINUTE)
    expect(server.reads(BOB)).toBe(5)

    focus()
    await jest.advanceTimersByTimeAsync(30 * SECOND)
    expect(server.reads(BOB)).toBe(7)
  })
})

// #1298, D761 (D474 stands): before saying the user online, the class reads
// their status from the server and puts that one back: Synapse rewrites
// status_msg on every PUT, and another device or browser may have changed it.
// Only a status saved here while that read is on its way wins over it.
describe('MatrixPresence, keeping the user online (#1298)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  const statusesSent = (server: Polled): string[] =>
    server.sent.map(body => body.status_msg)

  /** The user has the status « Lunch » and a visible tab since `now`. */
  async function online(): Promise<Polled> {
    const server = polledServer({ me: OWN })
    server.statuses.set(OWN, 'Lunch')
    server.presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(0)
    return server
  }

  it('says the user online once per 30 s, with the status read from the server just before', async () => {
    const server = await online()

    await jest.advanceTimersByTimeAsync(4 * MINUTE)

    expect(server.sent).toHaveLength(9)
    expect(new Set(statusesSent(server))).toEqual(new Set(['Lunch']))
    expect(server.reads(OWN)).toBe(9)
  })

  it('puts back the status set from another device, never the one it sent before', async () => {
    const server = await online()

    await jest.advanceTimersByTimeAsync(40 * SECOND)
    server.statuses.set(OWN, 'From my phone')
    await jest.advanceTimersByTimeAsync(MINUTE)

    expect(statusesSent(server).slice(2)).toEqual([
      'From my phone',
      'From my phone'
    ])
    expect(server.statuses.get(OWN)).toBe('From my phone')
  })

  it('reads the user only before saying them online, even shown on a screen', async () => {
    const server = await online()
    server.presence.subscribeFocus()
    server.presence.subscribeShown(OWN)
    showPriority(server.presence, OWN)

    await jest.advanceTimersByTimeAsync(4 * MINUTE)

    expect(server.sent).toHaveLength(9)
    expect(server.reads(OWN)).toBe(9)
  })

  it('never puts back the old status when one is saved while the own presence is read', async () => {
    const server = polledServer({ me: OWN, held: true })
    server.statuses.set(OWN, 'Old')
    server.presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(0)
    const reading = [...server.waiting]

    await server.presence.saveStatus('New')
    // The read of the start left before the save: it answers « Old »
    server.statuses.set(OWN, 'Old')
    for (const read of reading) read.answer()
    await jest.advanceTimersByTimeAsync(MINUTE)

    expect(statusesSent(server).length).toBeGreaterThan(1)
    expect(new Set(statusesSent(server))).toEqual(new Set(['New']))
  })

  // Review of #1298: two browsers of one account, each keeping its own copy
  // of the status, write it over each other, Synapse rewriting it on each PUT
  it('never puts back an old status over the one saved in another browser of the account', async () => {
    const server = polledServer({ me: OWN })
    server.statuses.set(OWN, 'Old')
    const here = server.presence
    const there = server.otherSession()
    here.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(10 * SECOND)
    there.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(10 * SECOND)

    await here.saveStatus('New')
    const beforeSave = server.sent.length - 1
    await jest.advanceTimersByTimeAsync(6 * MINUTE)

    const written = statusesSent(server).slice(beforeSave)
    // Both browsers kept saying online: two PUTs per 30 s
    expect(written.length).toBeGreaterThanOrEqual(24)
    expect([...new Set(written)]).toEqual(['New'])
    expect(server.statuses.get(OWN)).toBe('New')
    expect(await here.fetchStatus(OWN)).toBe('New')
    expect(await there.fetchStatus(OWN)).toBe('New')
  })

  it('keeps the user online with the status they saved', async () => {
    const server = await online()

    await jest.advanceTimersByTimeAsync(10 * SECOND)
    await server.presence.saveStatus('Back at 3')
    await jest.advanceTimersByTimeAsync(MINUTE)

    expect(statusesSent(server).slice(1)).toEqual([
      'Back at 3',
      'Back at 3',
      'Back at 3'
    ])
  })

  it('puts back the status set from another device when the tab is visible again', async () => {
    const server = polledServer({ me: OWN })
    server.statuses.set(OWN, 'Lunch')
    const hide = server.presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(MINUTE)
    hide()
    await jest.advanceTimersByTimeAsync(MINUTE)
    const whileHidden = server.sent.length
    server.statuses.set(OWN, 'From my phone')

    server.presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(MINUTE)

    expect(statusesSent(server).slice(whileHidden)).toEqual([
      'From my phone',
      'From my phone',
      'From my phone'
    ])
    expect(server.statuses.get(OWN)).toBe('From my phone')
  })
})

/*
 * #1255: the second status change in a row hung for several seconds. Synapse
 * rate-limits presence (rc_presence) and says when to come back: the screen
 * must not wait for that, the change is shown at once and sent when allowed.
 */
describe('MatrixPresence.saveStatus under the presence rate limit (#1255)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  function limitedFor(ms: number): {
    presence: MatrixPresence
    sent: unknown[]
  } {
    const sent: unknown[] = []
    let first = true
    // eslint-disable-next-line no-restricted-syntax -- a stub of the one call used
    const client = {
      setPresence: (body: unknown) => {
        if (first) {
          first = false
          return Promise.reject(
            new MatrixError(
              { errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: ms },
              429
            )
          )
        }
        sent.push(body)
        return Promise.resolve()
      }
    } as unknown as MatrixClient
    return { presence: new MatrixPresence(client), sent }
  }

  it('answers at once when the server asks to come back in 8 s', async () => {
    const { presence } = limitedFor(8000)
    let settled = false
    void presence.saveStatus('Back at 3').then(() => {
      settled = true
      return null
    })

    await jest.advanceTimersByTimeAsync(500)

    expect(settled).toBe(true)
  })

  it('still sends the status once the server allows it', async () => {
    const { presence, sent } = limitedFor(8000)
    void presence.saveStatus('Back at 3')

    await jest.advanceTimersByTimeAsync(9000)

    expect(sent).toEqual([{ presence: 'online', status_msg: 'Back at 3' }])
  })
})

// Clément, 2026-12-15: a status and a presence shown together cost one GET
describe('MatrixPresence, one GET for a person read twice at once', () => {
  it('answers fetchStatus and fetchPresence of the same person with one GET', async () => {
    const server = polledServer({ held: true })
    server.statuses.set(BOB, '🏖️ Off')

    const status = server.presence.fetchStatus(BOB)
    const state = server.presence.fetchPresence(BOB)
    server.waiting.forEach(each => {
      each.answer()
    })

    expect(await status).toBe('🏖️ Off')
    expect(await state).not.toBeNull()
    expect(server.reads(BOB)).toBe(1)
  })

  it('reads again once the first answer came', async () => {
    const server = polledServer()

    await server.presence.fetchStatus(BOB)
    await server.presence.fetchPresence(BOB)

    expect(server.reads(BOB)).toBe(2)
  })

  it('does not share a GET between two people', async () => {
    const server = polledServer()

    await Promise.all([
      server.presence.fetchStatus(BOB),
      server.presence.fetchStatus(CAROL)
    ])

    expect(server.reads(BOB)).toBe(1)
    expect(server.reads(CAROL)).toBe(1)
  })
})
