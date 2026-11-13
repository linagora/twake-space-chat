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
