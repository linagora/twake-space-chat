import { answer } from '@/test/http'

import { TomDirectory } from './TomDirectory'

/*
 * The address book read from ToM. An outage must not read as an empty book:
 * « Schedule a meeting » says it could not add the attendees, and reads the
 * book again at its next opening instead of keeping an empty one for the
 * session (#1050, Clément, 2026-11-08).
 */
describe('TomDirectory, the address book', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const directory = new TomDirectory('https://tom', () => 'Bearer t')

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('reads the people of the book, with their e-mail', async () => {
    fetchMock.mockResolvedValue(
      answer(200, {
        contacts: [{ mxid: '@bob:tom', cn: 'Bob', mail: 'bob@tom.test' }]
      })
    )

    expect(await directory.fetchAddressBook()).toEqual([
      expect.objectContaining({ userId: '@bob:tom', emails: ['bob@tom.test'] })
    ])
  })

  it('answers an empty book when ToM has nobody in it', async () => {
    fetchMock.mockResolvedValue(answer(200, { contacts: [] }))

    expect(await directory.fetchAddressBook()).toEqual([])
  })

  it('fails when ToM answers an error, so an outage is not an empty book', async () => {
    fetchMock.mockResolvedValue(answer(500))

    await expect(directory.fetchAddressBook()).rejects.toThrow()
  })

  it('fails when ToM cannot be reached, so an outage is not an empty book', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(directory.fetchAddressBook()).rejects.toThrow()
  })
})

/*
 * #1363: each lookup is taken from the rate limit of the user at ToM; a
 * search the user typed past is cancelled, not left to run.
 */
describe('TomDirectory, the people search', () => {
  const realFetch = global.fetch
  /** The signal of the last request sent to ToM. */
  let sentSignal: AbortSignal | null | undefined
  const directory = new TomDirectory('https://tom', () => 'Bearer t')
  // The port takes the signal of the search
  const fetchContacts = directory.fetchContacts.bind(directory) as (
    query: string,
    signal: AbortSignal
  ) => Promise<unknown>

  beforeEach(() => {
    sentSignal = undefined
    global.fetch = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          sentSignal = init?.signal
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'))
          })
        })
    ) as typeof fetch
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('an outdated search aborts its request to ToM', async () => {
    const outdated = new AbortController()

    void fetchContacts('bob', outdated.signal).catch(() => null)
    await Promise.resolve()
    outdated.abort()

    // At once, not when the time limit of the request runs out
    expect(sentSignal?.aborted).toBe(true)
  })
})

/*
 * The people search answers as the user types: what ToM finds, and nobody
 * when ToM fails or cannot be reached, so the search shows no one rather
 * than an error (the port answers a list, never a failure).
 */
describe('TomDirectory, what the people search finds', () => {
  const realFetch = global.fetch
  let fetchMock: jest.Mock
  const directory = new TomDirectory('https://tom', () => 'Bearer t')

  beforeEach(() => {
    fetchMock = jest.fn()
    global.fetch = fetchMock
  })

  afterEach(() => {
    global.fetch = realFetch
  })

  it('finds the people ToM matches, active ones first', async () => {
    fetchMock.mockResolvedValue(
      answer(200, {
        matches: [{ uid: '@bob:tom', displayName: 'Bob Durand' }],
        inactive_matches: [{ uid: '@carol:tom', displayName: 'Carol' }]
      })
    )

    expect(await directory.fetchContacts('bo')).toEqual([
      expect.objectContaining({
        userId: '@bob:tom',
        displayName: 'Bob Durand'
      }),
      expect.objectContaining({ userId: '@carol:tom', displayName: 'Carol' })
    ])
  })

  it('finds nobody when ToM answers an error', async () => {
    fetchMock.mockResolvedValue(
      answer(500, { matches: [{ uid: '@bob:tom', displayName: 'Bob' }] })
    )

    expect(await directory.fetchContacts('bo')).toEqual([])
  })

  it('finds nobody when ToM cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    expect(await directory.fetchContacts('bo')).toEqual([])
  })

  it('finds nobody, without failing, when the search is cancelled', async () => {
    fetchMock.mockRejectedValue(new DOMException('aborted', 'AbortError'))

    expect(
      await directory.fetchContacts('bo', new AbortController().signal)
    ).toEqual([])
  })
})
