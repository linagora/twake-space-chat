import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from './MatrixPresence'

// Clément, 2026-12-04: « Synchronise le status Matrix avec Ne pas déranger :
// les pastilles de présence, quand c'est activé il faut la lune. » Do not
// disturb is the master push rule (D652), which others cannot see: it is
// published as presence `unavailable` plus the profile field
// `app.twake.chat.do_not_disturb` (MSC4133), read by the others only for a
// person whose presence is `unavailable`.

const FIELD = 'app.twake.chat.do_not_disturb'
const OWN = '@me:x'
const BOB = '@bob:localhost'

interface Sent {
  presence: string
  status_msg: string
}

interface Server {
  presence: MatrixPresence
  /** The presence of each person, as the server says it. */
  presences: Map<string, string>
  /** The profile field of each person; absent = M_NOT_FOUND. */
  fields: Map<string, unknown>
  /** Make every profile request fail with that error. */
  profileFails: (error: Error) => void
  sent: Sent[]
  fieldReads: string[]
  fieldWrites: [string, unknown][]
  fieldDeletes: string[]
}

function server(): Server {
  const presences = new Map<string, string>()
  const fields = new Map<string, unknown>()
  const sent: Sent[] = []
  const fieldReads: string[] = []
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
    getExtendedProfileProperty: (userId: string, key: string) => {
      fieldReads.push(`${userId}/${key}`)
      const refused = guard()
      if (refused) return refused
      return fields.has(`${userId}/${key}`)
        ? Promise.resolve(fields.get(`${userId}/${key}`))
        : Promise.reject(new MatrixError({ errcode: 'M_NOT_FOUND' }, 404))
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
    fieldReads,
    fieldWrites,
    fieldDeletes
  }
}

/** Reads through the port, with the field type the need adds to the state. */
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

  it('does not say it for a person who is away and has no field (404)', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')

    expect(await dndOf(s, BOB)).toBe(false)
  })

  it('does not say it, and does not throw, when the profile cannot be read', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    s.fields.set(`${BOB}/${FIELD}`, true)
    s.profileFails(new MatrixError({ errcode: 'M_UNKNOWN' }, 500))

    expect(await dndOf(s, BOB)).toBe(false)
  })

  it('does not say it when the field is not true', async () => {
    const s = server()
    s.presences.set(BOB, 'unavailable')
    s.fields.set(`${BOB}/${FIELD}`, 'yes')

    expect(await dndOf(s, BOB)).toBe(false)
  })

  it.each(['online', 'offline'])(
    'does not read the field of a person who is %s, and does not say it',
    async presence => {
      const s = server()
      s.presences.set(BOB, presence)
      s.fields.set(`${BOB}/${FIELD}`, true)

      expect(await dndOf(s, BOB)).toBe(false)
      expect(s.fieldReads).toEqual([])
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
    // First read of the person: no moon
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

// The reload bug: the preset lived in memory only, so after a reload the
// keep-online sent `online` while Do not disturb was on.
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
