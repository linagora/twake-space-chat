import type { MatrixClient } from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'

/*
 * The steps of the first-run dialog already seen (need of Clément,
 * 2026-11-14): kept in the account data `app.twake.chat.personalized` as
 * `{ seen: string[] }`, so that a new browser does not ask again what the
 * user answered on another. ToM has no write endpoint: the account data is
 * the Matrix-spec place (D418). Nothing seen: an empty list.
 */

const TYPE = 'app.twake.chat.personalized'

const prefsWith = (
  stored: Record<string, unknown>,
  setAccountData: jest.Mock = jest.fn((type: string, content: unknown) => {
    stored[type] = content
    return Promise.resolve({})
  })
): MatrixAccountPrefs =>
  new MatrixAccountPrefs(
    // eslint-disable-next-line no-restricted-syntax -- a stub of the few calls used
    {
      getAccountData: (type: string) =>
        type in stored ? { getContent: () => stored[type] } : undefined,
      setAccountData
    } as unknown as MatrixClient,
    () => undefined
  )

describe('the steps seen, read', () => {
  it('is empty for an account that never saw the dialog', async () => {
    expect(await prefsWith({}).fetchPersonalizedSteps()).toEqual([])
  })

  it('is the list the account holds', async () => {
    const prefs = prefsWith({ [TYPE]: { seen: ['density', 'order'] } })

    expect(await prefs.fetchPersonalizedSteps()).toEqual(['density', 'order'])
  })

  it('keeps an id it does not know: a newer version wrote it', async () => {
    const prefs = prefsWith({
      [TYPE]: { seen: ['density', 'from-the-future'] }
    })

    expect(await prefs.fetchPersonalizedSteps()).toEqual([
      'density',
      'from-the-future'
    ])
  })

  it.each<[string, unknown]>([
    ['no list', {}],
    ['a list that is no array', { seen: 'density' }],
    ['a string', 'density'],
    ['nothing', null]
  ])('is empty for malformed content: %s', async (_case, content) => {
    expect(
      await prefsWith({ [TYPE]: content }).fetchPersonalizedSteps()
    ).toEqual([])
  })

  it('drops the entries that are no string', async () => {
    const prefs = prefsWith({ [TYPE]: { seen: ['density', 3, null, 'order'] } })

    expect(await prefs.fetchPersonalizedSteps()).toEqual(['density', 'order'])
  })
})

describe('the steps seen, saved', () => {
  it('writes { seen } and reads it back', async () => {
    const stored: Record<string, unknown> = {}
    const prefs = prefsWith(stored)

    expect(await prefs.savePersonalizedSteps(['density', 'theme'])).toEqual({
      ok: true
    })

    expect(stored[TYPE]).toEqual({ seen: ['density', 'theme'] })
    expect(await prefs.fetchPersonalizedSteps()).toEqual(['density', 'theme'])
  })

  it('says the request failed when the server refuses the write', async () => {
    const prefs = prefsWith(
      {},
      jest.fn(() => Promise.reject(new Error('M_FORBIDDEN')))
    )

    expect(await prefs.savePersonalizedSteps(['density'])).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(await prefs.fetchPersonalizedSteps()).toEqual([])
  })
})
