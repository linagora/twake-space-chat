import { ConnectionError, MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

const FIELD = 'app.twake.chat.do_not_disturb'
const OWN = '@me:x'
const BOB = '@bob:localhost'

interface Sent {
  presence: string
  status_msg: string
}

interface Server {
  presence: MatrixPresence
  presences: Map<string, string>
  fields: Map<string, unknown>
  profileFails: (error: Error | null) => void
  sent: Sent[]
  profileReads: string[]
  fieldWrites: [string, unknown][]
  fieldDeletes: string[]
}

function server(): Server {
  const presences = new Map<string, string>()
  const fields = new Map<string, unknown>()
  const sent: Sent[] = []
  const profileReads: string[] = []
  const fieldWrites: [string, unknown][] = []
  const fieldDeletes: string[] = []
  let failure: Error | null = null
  const guard = (): Promise<void> | null =>
    failure === null ? null : Promise.reject(failure)
  // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
  const client = {
    getUserId: () => OWN,
    getPresence: (userId: string) =>
      Promise.resolve({
        presence: presences.get(userId) ?? 'online',
        status_msg: 'Lunch',
        last_active_ago: 1000
      }),
    setPresence: (body: Sent) => {
      sent.push(body)
      presences.set(OWN, body.presence)
      return Promise.resolve()
    },
    getExtendedProfile: (userId: string) => {
      profileReads.push(userId)
      const refused = guard()
      if (refused) return refused
      const own = [...fields]
        .filter(([path]) => path.startsWith(`${userId}/`))
        .map(([path, value]) => [path.slice(userId.length + 1), value])
      return Promise.resolve({
        displayname: 'Bob',
        ...Object.fromEntries(own)
      })
    },
    setExtendedProfileProperty: (key: string, value: unknown) => {
      fieldWrites.push([key, value])
      const refused = guard()
      if (refused) return refused
      fields.set(`${OWN}/${key}`, value)
      return Promise.resolve()
    },
    deleteExtendedProfileProperty: (key: string) => {
      fieldDeletes.push(key)
      const refused = guard()
      if (refused) return refused
      fields.delete(`${OWN}/${key}`)
      return Promise.resolve()
    }
  } as unknown as MatrixClient
  return {
    presence: new MatrixPresence(client),
    presences,
    fields,
    profileFails: error => {
      failure = error
    },
    sent,
    profileReads,
    fieldWrites,
    fieldDeletes
  }
}

async function dndOf(s: Server, userId: string): Promise<unknown> {
  const state = await s.presence.fetchPresence(userId)
  return (state as { isDoNotDisturb?: boolean } | null)?.isDoNotDisturb
}

describe('MatrixPresence, reading Do not disturb of a person', () => {
  it('says Do not disturb for a person who is away and whose field is true', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    s.fields.set(`${BOB}/${FIELD}`, true)

    expect(await dndOf(s, BOB)).toBe(true)
  })

  it('does not say it for a person who is away and has no field', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')

    expect(await dndOf(s, BOB)).toBe(false)
    expect(s.profileReads).toEqual([BOB])
  })

  it('does not say it, and does not throw, when the profile cannot be read', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    s.fields.set(`${BOB}/${FIELD}`, true)
    s.profileFails(new MatrixError({ errcode: 'M_UNKNOWN' }, 500))

    expect(await dndOf(s, BOB)).toBe(false)
    expect(s.profileReads).toEqual([BOB])
  })

  it('does not say it when the field is not true', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    s.fields.set(`${BOB}/${FIELD}`, 'yes')

    expect(await dndOf(s, BOB)).toBe(false)
    expect(s.profileReads).toEqual([BOB])
  })

  it.each(['online', 'offline'])(
    'does not read the profile of a person who is %s, and does not say it',
    async presence => {
      const s = server()
      s.presences.set(BOB, presence)
      s.fields.set(`${BOB}/${FIELD}`, true)

      expect(await dndOf(s, BOB)).toBe(false)
      expect(s.profileReads).toEqual([])
    }
  )
})

describe('MatrixPresence, the poll and Do not disturb', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('tells the listeners when only Do not disturb changed', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    const heard: unknown[] = []
    const stop = s.presence.subscribe((userId, _status, state) => {
      heard.push([
        userId,
        (state as { isDoNotDisturb?: boolean }).isDoNotDisturb
      ])
    })
    const blur = s.presence.subscribeFocus()
    const unshow = s.presence.subscribeShown(BOB, { priority: true })
    await s.presence.fetchPresence(BOB)
    heard.length = 0

    s.fields.set(`${BOB}/${FIELD}`, true)
    await jest.advanceTimersByTimeAsync(30_000)

    expect(heard).toContainEqual([BOB, true])
    unshow()
    blur()
    stop()
  })
})

function show(s: Server, userId: string): () => void {
  return s.presence.subscribeShown(userId, { priority: true })
}

async function knownAsDnd(): Promise<Server> {
  const s = server()
  s.presences.set(BOB, 'unavailable')
  s.fields.set(`${BOB}/${FIELD}`, true)
  show(s, BOB)
  expect(await dndOf(s, BOB)).toBe(true)
  s.profileReads.length = 0
  return s
}

describe('MatrixPresence, one fetch of a shown person who is away', () => {
  function shownAway(): Server {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    show(s, BOB)
    return s
  }

  it('reads the profile once for one fetchPresence', async () => {
    const s = shownAway()

    await s.presence.fetchPresence(BOB)

    expect(s.profileReads).toEqual([BOB])
  })

  it('reads the profile once for fetchPresence and fetchStatus at the same time', async () => {
    const s = shownAway()

    await Promise.all([
      s.presence.fetchPresence(BOB),
      s.presence.fetchStatus(BOB)
    ])

    expect(s.profileReads).toEqual([BOB])
  })
})

describe('MatrixPresence, a profile read that fails for a moment', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it.each([
    [
      '429 M_LIMIT_EXCEEDED',
      new MatrixError({ errcode: 'M_LIMIT_EXCEEDED' }, 429)
    ],
    ['500', new MatrixError({ errcode: 'M_UNKNOWN' }, 500)],
    ['a network error', new ConnectionError('fetch failed')]
  ])(
    'keeps the moon of a person known as Do not disturb on %s, until a read says otherwise',
    async (_name, failure) => {
      const s = await knownAsDnd()
      const heard: (boolean | undefined)[] = []
      const stop = s.presence.subscribe((userId, _status, state) => {
        if (userId === BOB) {
          heard.push((state as { isDoNotDisturb?: boolean }).isDoNotDisturb)
        }
      })
      const blur = s.presence.subscribeFocus()

      s.profileFails(failure)
      await jest.advanceTimersByTimeAsync(30_000)

      expect(s.profileReads).not.toEqual([])
      expect(heard).not.toContain(false)
      expect(await dndOf(s, BOB)).toBe(true)

      s.profileFails(null)
      s.fields.delete(`${BOB}/${FIELD}`)
      await jest.advanceTimersByTimeAsync(30_000)

      expect(heard).toContain(false)
      blur()
      stop()
    }
  )
})

describe('MatrixPresence, a profile answer that refuses', () => {
  it.each([
    [404, 'M_NOT_FOUND'],
    [403, 'M_FORBIDDEN']
  ])(
    'no longer says Do not disturb once the profile answers %i %s',
    async (status, errcode) => {
      const s = await knownAsDnd()

      s.profileFails(new MatrixError({ errcode }, status))

      expect(await dndOf(s, BOB)).toBe(false)
      expect(s.profileReads).not.toEqual([])
    }
  )

  it('does not say it, and does not throw, for a shown person whose first read fails', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    s.fields.set(`${BOB}/${FIELD}`, true)
    s.profileFails(new ConnectionError('fetch failed'))
    show(s, BOB)

    expect(await dndOf(s, BOB)).toBe(false)
  })
})

describe('MatrixPresence.syncDoNotDisturb', () => {
  it('on: presence unavailable, the status kept, and the profile field true', async () => {
    const s = server()

    await s.presence.syncDoNotDisturb(true)

    expect(s.sent).toEqual([{ presence: 'unavailable', status_msg: 'Lunch' }])
    expect(s.fieldWrites).toEqual([[FIELD, true]])
  })

  it('off after on: back online, the status kept, and the field deleted', async () => {
    const s = server()
    await s.presence.syncDoNotDisturb(true)
    s.sent.length = 0

    await s.presence.syncDoNotDisturb(false)

    expect(s.sent).toEqual([{ presence: 'online', status_msg: 'Lunch' }])
    expect(s.fieldDeletes).toEqual([FIELD])
  })

  it.each(['away', 'vacation'] as const)(
    'off while the preset is %s: the presence stays, the field is deleted',
    async preset => {
      const s = server()
      await s.presence.saveStatus(null, preset)
      s.sent.length = 0

      await s.presence.syncDoNotDisturb(false)

      expect(s.sent).toEqual([])
      expect(s.fieldDeletes).toEqual([FIELD])
    }
  )

  it('never throws when the profile requests fail', async () => {
    const s = server()
    s.profileFails(new MatrixError({ errcode: 'M_UNKNOWN' }, 500))

    await expect(s.presence.syncDoNotDisturb(true)).resolves.toBeUndefined()
    await expect(s.presence.syncDoNotDisturb(false)).resolves.toBeUndefined()
  })

  it('on a server without MSC4133 (404 to the field), still sets the presence', async () => {
    const s = server()
    s.profileFails(new MatrixError({ errcode: 'M_UNRECOGNIZED' }, 404))

    await s.presence.syncDoNotDisturb(true)

    expect(s.sent).toEqual([{ presence: 'unavailable', status_msg: 'Lunch' }])
  })
})

describe('MatrixPresence, keeping online while Do not disturb is on', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('keeps sending unavailable, never online, after it was synced on', async () => {
    const s = server()
    await s.presence.syncDoNotDisturb(true)
    s.sent.length = 0

    const stop = s.presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(60_000)
    stop()

    expect(s.sent.length).toBeGreaterThan(0)
    expect(s.sent.map(body => body.presence)).not.toContain('online')
    expect(new Set(s.sent.map(body => body.presence))).toEqual(
      new Set(['unavailable'])
    )
  })

  it('is online again once it was synced off', async () => {
    const s = server()
    await s.presence.syncDoNotDisturb(true)
    await s.presence.syncDoNotDisturb(false)
    s.sent.length = 0

    const stop = s.presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(0)
    stop()

    expect(s.sent.map(body => body.presence)).toEqual(['online'])
  })
})
