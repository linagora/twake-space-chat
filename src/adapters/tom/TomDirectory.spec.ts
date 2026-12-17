import { answer } from '@/test/http'

import { TomDirectory } from './TomDirectory'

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

describe('TomDirectory, the people search', () => {
  const realFetch = global.fetch
  let sentSignal: AbortSignal | null | undefined
  const directory = new TomDirectory('https://tom', () => 'Bearer t')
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

    expect(sentSignal?.aborted).toBe(true)
  })
})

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
