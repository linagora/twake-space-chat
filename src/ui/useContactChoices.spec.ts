import { type Contact } from '@/domain/contact'

import { pickChoices } from './useContactChoices'

const person = (userId: string, displayName: string, email = ''): Contact => ({
  userId,
  displayName,
  firstName: null,
  lastName: null,
  emails: email ? [email] : [],
  phones: [],
  avatarUrl: null
})
const names = (people: Contact[]): string[] =>
  people.map(({ displayName }) => displayName)

describe('pickChoices', () => {
  const ann = person('@ann:x', 'Ann Lee', 'ann@corp.example')
  const bob = person('@bob:x', 'Bob Ray')

  it('keeps who the book holds by name, id or e-mail', () => {
    expect(names(pickChoices([ann, bob], [], 'lee', '@me:x'))).toEqual([
      'Ann Lee'
    ])
    expect(names(pickChoices([ann, bob], [], '@bob', '@me:x'))).toEqual([
      'Bob Ray'
    ])
    expect(names(pickChoices([ann, bob], [], 'corp.', '@me:x'))).toEqual([
      'Ann Lee'
    ])
  })

  it('adds who only the directory found, after the book', () => {
    const dan = person('@dan:x', 'Dan Fox')
    expect(names(pickChoices([ann], [dan], 'a', '@me:x'))).toEqual([
      'Ann Lee',
      'Dan Fox'
    ])
  })

  it('shows a person once, under the name of the book', () => {
    const twice = person('@ann:x', 'Directory Ann')
    expect(names(pickChoices([ann, ann], [twice], 'ann', '@me:x'))).toEqual([
      'Ann Lee'
    ])
  })

  it('never offers the user', () => {
    expect(pickChoices([ann], [bob], '', '@ann:x')).toEqual([bob])
  })
})
