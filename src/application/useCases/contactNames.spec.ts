import { type Contact } from '@/domain/contact'

import { makeContactNames } from './contactNames'

const contact = (
  userId: string,
  displayName: string,
  contactId?: string
): Contact => ({
  userId,
  displayName,
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl: null,
  contactId
})

describe('makeContactNames', () => {
  it('keeps the names of the address book entries only, and reads again after a reset', async () => {
    let book = [contact('@a:x', 'Ann', 'c1'), contact('@b:x', 'Org Bob')]
    const fetchAddressBook = jest.fn(() => Promise.resolve(book))
    const names = makeContactNames({
      directory: { fetchAddressBook } as never
    })
    expect([...(await names.read())]).toEqual([['@a:x', 'Ann']])
    await names.read()
    expect(fetchAddressBook).toHaveBeenCalledTimes(1)
    book = [contact('@a:x', 'Anna', 'c1')]
    names.reset()
    expect((await names.read()).get('@a:x')).toBe('Anna')
  })
})
