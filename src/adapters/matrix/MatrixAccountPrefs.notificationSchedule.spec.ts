import type { MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'

/*
 * The notification schedule of the account (need of Clément, 2026-11-20),
 * kept in the global account data `app.twake.chat.notification_schedule` as
 * `{ enabled, timezone, days: [ISO 1 = Monday .. 7 = Sunday], start: "HH:MM", end: "HH:MM" }`,
 * the same on every device. Read tolerantly: content that cannot be read is
 * no schedule. The client writes that account data only: never the master
 * push rule, which a module of Synapse flips at the edges of the hours.
 */

const TYPE = 'app.twake.chat.notification_schedule'

const OFFICE = {
  enabled: true,
  timezone: 'Europe/Paris',
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00'
}

/**
 * A client whose account data is `stored`, and which writes there: nothing
 * else, so a write of a push rule would throw.
 */
const clientWith = (
  stored: Record<string, unknown>,
  setAccountData: jest.Mock = jest.fn((type: string, content: unknown) => {
    stored[type] = content
    return Promise.resolve({})
  })
): MatrixClient =>
  // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
  ({
    getAccountData: (type: string) =>
      type in stored ? { getContent: () => stored[type] } : undefined,
    setAccountData
  }) as unknown as MatrixClient

const prefsWith = (
  stored: Record<string, unknown>,
  setAccountData?: jest.Mock
): MatrixAccountPrefs =>
  new MatrixAccountPrefs(clientWith(stored, setAccountData), () => undefined)

describe('the notification schedule, read', () => {
  it('is none for an account that never set one', async () => {
    expect(await prefsWith({}).fetchNotificationSchedule()).toBeNull()
  })

  it('is the schedule the account holds', async () => {
    expect(
      await prefsWith({ [TYPE]: OFFICE }).fetchNotificationSchedule()
    ).toEqual(OFFICE)
  })

  it('is the schedule set on another device, once the sync brought it', async () => {
    const stored: Record<string, unknown> = {}
    const prefs = prefsWith(stored)
    expect(await prefs.fetchNotificationSchedule()).toBeNull()

    stored[TYPE] = { ...OFFICE, start: '08:00' }

    expect(await prefs.fetchNotificationSchedule()).toEqual({
      ...OFFICE,
      start: '08:00'
    })
  })

  it.each<[string, unknown]>([
    ['a string', 'office'],
    ['nothing', null],
    ['no field', {}],
    ['days that are no list', { ...OFFICE, days: 'weekdays' }],
    ['a time that is no time', { ...OFFICE, end: '6pm' }]
  ])('is none for malformed content: %s', async (_case, content) => {
    expect(
      await prefsWith({ [TYPE]: content }).fetchNotificationSchedule()
    ).toBeNull()
  })
})

describe('the notification schedule, saved', () => {
  it('writes the schedule in the account data, and reads it back', async () => {
    const stored: Record<string, unknown> = {}
    const setAccountData = jest.fn((type: string, content: unknown) => {
      stored[type] = content
      return Promise.resolve({})
    })
    const prefs = prefsWith(stored, setAccountData)

    expect(await prefs.saveNotificationSchedule(OFFICE)).toEqual({ ok: true })

    expect(setAccountData).toHaveBeenCalledTimes(1)
    expect(setAccountData).toHaveBeenCalledWith(TYPE, OFFICE)
    expect(await prefs.fetchNotificationSchedule()).toEqual(OFFICE)
  })

  it('writes a schedule turned off with its hours, for the next time', async () => {
    const stored: Record<string, unknown> = { [TYPE]: OFFICE }
    const prefs = prefsWith(stored)

    expect(
      await prefs.saveNotificationSchedule({ ...OFFICE, enabled: false })
    ).toEqual({ ok: true })

    expect(stored[TYPE]).toEqual({ ...OFFICE, enabled: false })
  })

  it('says the request failed when the server refuses the write, and keeps the old schedule', async () => {
    const prefs = prefsWith(
      { [TYPE]: OFFICE },
      jest.fn(() => Promise.reject(new Error('M_FORBIDDEN')))
    )

    expect(
      await prefs.saveNotificationSchedule({ ...OFFICE, start: '10:00' })
    ).toEqual({ ok: false, error: 'request_failed' })
    expect(await prefs.fetchNotificationSchedule()).toEqual(OFFICE)
  })
})
