import { type Contact } from '@/domain/contact'
import { matchMembers, mentionText } from '@/domain/mention'
import { type Message } from '@/domain/message'

import {
  FIRST_NAMES_WAIT_MS,
  makeContactNames,
  renameEntries,
  renamePeople,
  renameSenders
} from './contactNames'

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
    const fetchOwnContacts = jest.fn(() => Promise.resolve(book))
    const names = makeContactNames({
      directory: { fetchOwnContacts } as never
    })
    expect([...(await names.read())]).toEqual([['@a:x', 'Ann']])
    await names.read()
    expect(fetchOwnContacts).toHaveBeenCalledTimes(1)
    book = [contact('@a:x', 'Anna', 'c1')]
    names.reset()
    expect((await names.read()).get('@a:x')).toBe('Anna')
  })
})

describe('makeContactNames when the names are stale', () => {
  afterEach(() => jest.useRealTimers())

  it('returns the old names at once, then the new ones once the refresh is done', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] })
    let release: (book: Contact[]) => void = () => undefined
    const fetchOwnContacts = jest
      .fn()
      .mockResolvedValueOnce([contact('@a:x', 'Ann', 'c1')])
      .mockImplementationOnce(
        () => new Promise<Contact[]>(resolve => (release = resolve))
      )
    const names = makeContactNames({ directory: { fetchOwnContacts } as never })
    await names.read()
    jest.advanceTimersByTime(61_000)
    // The refresh is pending: the read does not wait for it
    expect((await names.read()).get('@a:x')).toBe('Ann')
    await names.read()
    expect(fetchOwnContacts).toHaveBeenCalledTimes(2)
    release([contact('@a:x', 'Anna', 'c1')])
    await jest.advanceTimersByTimeAsync(0)
    expect((await names.read()).get('@a:x')).toBe('Anna')
  })
})

describe('renamePeople in the « @ » suggestions', () => {
  const names = new Map([['@cguyon:x', 'Boss']])
  const members = renamePeople(
    [
      { userId: '@cguyon:x', name: 'Clément Guyon' },
      { userId: '@smaillard:x', name: 'smaillard' }
    ],
    names
  )

  it('shows the name given to the contact', () => {
    expect(members[0]).toEqual({
      userId: '@cguyon:x',
      name: 'Boss',
      matrixName: 'Clément Guyon'
    })
    expect(members[1]).toEqual({ userId: '@smaillard:x', name: 'smaillard' })
  })

  it('writes the Matrix name in the message, never the private one', () => {
    expect(members.map(mentionText)).toEqual(['Clément Guyon', 'smaillard'])
  })

  it('finds the person by that name, the Matrix name and the user id', () => {
    // The given name, a word of the Matrix name, the user id
    for (const query of ['bos', 'clement', 'cguy']) {
      expect(matchMembers(members, query, '@me:x')[0]?.userId).toBe('@cguyon:x')
    }
  })
})

describe('renameSenders and renameEntries', () => {
  const names = new Map([['@a:x', 'Ann']])

  it('renames the sender, the quoted author, who reacted, who read and the last thread reply', () => {
    const [message] = renameSenders<Message>(
      [
        {
          senderId: '@a:x',
          senderName: 'a',
          replyTo: {
            messageId: '$q',
            senderId: '@a:x',
            senderName: 'a',
            text: ''
          },
          reactions: [
            {
              key: '👍',
              count: 1,
              ownReactionId: null,
              senders: [{ userId: '@a:x', name: 'a', avatarUrl: null }]
            }
          ],
          lastReadBy: [
            { userId: '@a:x', name: 'a', avatarUrl: null, readAt: null }
          ],
          thread: {
            lastReply: {
              senderId: '@a:x',
              senderName: 'a',
              text: '',
              sentAt: 0
            }
          }
        } as never
      ],
      names
    )
    expect(message?.senderName).toBe('Ann')
    expect(message?.replyTo?.senderName).toBe('Ann')
    expect(message?.reactions[0]?.senders[0]?.name).toBe('Ann')
    expect(message?.lastReadBy?.[0]?.name).toBe('Ann')
    expect(message?.thread?.lastReply?.senderName).toBe('Ann')
  })

  it('renames the sender of the last message of a room', () => {
    const [entry] = renameEntries(
      [
        {
          room: { id: '!r', name: 'Team' },
          lastMessage: { senderId: '@a:x', senderName: 'a' },
          lastReaction: null
        } as never
      ],
      names
    )
    expect(entry?.room.name).toBe('Team')
    expect(entry?.lastMessage?.senderName).toBe('Ann')
  })

  it('names a direct room after the contact, unless it has a name of its own', () => {
    const entry = (hasName: boolean): never =>
      ({
        room: { id: '!r', name: 'Plans', directUserId: '@a:x', hasName },
        lastMessage: null,
        lastReaction: null
      }) as never
    const [unnamed, named] = renameEntries([entry(false), entry(true)], names)
    expect(unnamed?.room.name).toBe('Ann')
    expect(named?.room.name).toBe('Plans')
  })
})

describe('makeContactNames without delay for the lists', () => {
  afterEach(() => jest.useRealTimers())

  it('answers with no names within the cap when ToM is slow, then the names land', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] })
    let release: (book: Contact[]) => void = () => undefined
    const names = makeContactNames({
      directory: {
        fetchOwnContacts: () =>
          new Promise<Contact[]>(resolve => (release = resolve))
      } as never
    })
    void names.read() // the prefetch
    const quick = names.readQuick()
    await jest.advanceTimersByTimeAsync(FIRST_NAMES_WAIT_MS)
    expect((await quick).size).toBe(0)

    release([contact('@a:x', 'Ann', 'c1')])
    expect((await names.read()).get('@a:x')).toBe('Ann')
  })

  it('keeps the names it has when ToM fails', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] })
    const fetchOwnContacts = jest
      .fn()
      .mockResolvedValueOnce([contact('@a:x', 'Ann', 'c1')])
      .mockRejectedValueOnce(new Error('ToM answered 503'))
    const names = makeContactNames({ directory: { fetchOwnContacts } as never })
    await names.read()
    jest.advanceTimersByTime(61_000)
    await names.read() // starts the refresh that fails
    await new Promise(resolve => {
      process.nextTick(resolve)
    })
    expect(fetchOwnContacts).toHaveBeenCalledTimes(2)
    expect((await names.read()).get('@a:x')).toBe('Ann')
  })

  it('serves the names kept on the device at once, and keeps the fresh ones', async () => {
    const write = jest.fn()
    const names = makeContactNames({
      directory: {
        fetchOwnContacts: () => Promise.resolve([contact('@a:x', 'Anna', 'c1')])
      } as never,
      cache: { read: () => new Map([['@a:x', 'Ann']]), write }
    })
    // No wait, no timer: the kept names answer
    expect((await names.readQuick()).get('@a:x')).toBe('Ann')
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(write).toHaveBeenCalledWith(new Map([['@a:x', 'Anna']]))
    expect((await names.read()).get('@a:x')).toBe('Anna')
  })
})
