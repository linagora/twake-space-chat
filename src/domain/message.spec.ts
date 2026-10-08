import { aMessage } from '@/test/builders'

import {
  findFirstUnreadId,
  isEditable,
  isSameDay,
  startsDay,
  startsGroup,
  type Message
} from './message'
import { type Poll } from './poll'

const makeMessage = (overrides: Partial<Message>): Message =>
  aMessage({ text: '', ...overrides })

describe('findFirstUnreadId', () => {
  const messages = [
    makeMessage({ id: '$1', isOwn: false }),
    makeMessage({ id: '$2', isOwn: false }),
    makeMessage({ id: '$mine', isOwn: true }),
    makeMessage({ id: '$3', isOwn: false })
  ]

  it('finds the first of the last unread messages of others', () => {
    expect(findFirstUnreadId(messages, 2)).toBe('$2')
  })

  it('stops at the oldest loaded one, and finds nothing without unread', () => {
    expect(findFirstUnreadId(messages, 10)).toBe('$1')
    expect(findFirstUnreadId(messages, 0)).toBe(null)
    expect(findFirstUnreadId([], 3)).toBe(null)
  })
})

const at = (iso: string): number => new Date(iso).getTime()

describe('isSameDay', () => {
  it('compares calendar days, not 24 hours', () => {
    expect(
      isSameDay(at('2026-10-05T00:10:00'), at('2026-10-05T23:50:00'))
    ).toBe(true)
    expect(
      isSameDay(at('2026-10-04T23:50:00'), at('2026-10-05T00:10:00'))
    ).toBe(false)
  })
})

describe('startsGroup and startsDay', () => {
  const first = makeMessage({ id: '$1', sentAt: at('2026-10-05T10:00:00') })

  it('starts a day and a group at the first message', () => {
    expect(startsDay([first], 0)).toBe(true)
    expect(startsGroup([first], 0)).toBe(true)
  })

  it('keeps one author talking in a row in the same group', () => {
    const next = makeMessage({ id: '$2', sentAt: at('2026-10-05T10:01:00') })

    expect(startsGroup([first, next], 1)).toBe(false)
    expect(startsDay([first, next], 1)).toBe(false)
  })

  it('starts a group for another author, a long pause or a new day', () => {
    const other = makeMessage({
      id: '$2',
      senderId: '@b:t',
      sentAt: at('2026-10-05T10:01:00')
    })
    const later = makeMessage({ id: '$3', sentAt: at('2026-10-05T10:10:00') })
    const tomorrow = makeMessage({
      id: '$4',
      sentAt: at('2026-10-06T10:00:00')
    })

    expect(startsGroup([first, other], 1)).toBe(true)
    expect(startsGroup([first, later], 1)).toBe(true)
    expect(startsGroup([first, tomorrow], 1)).toBe(true)
    expect(startsDay([first, tomorrow], 1)).toBe(true)
  })
})

describe('isEditable', () => {
  it('is a plain text of the user', () => {
    expect(isEditable(makeMessage({ isOwn: true }))).toBe(true)
    expect(isEditable(makeMessage({ isOwn: false }))).toBe(false)
    expect(isEditable(makeMessage({ isOwn: true, notice: 'deleted' }))).toBe(
      false
    )
  })

  it('is not a poll', () => {
    const poll: Poll = {
      question: 'Lunch?',
      answers: [],
      maxSelections: 1,
      isDisclosed: true,
      endedAt: null,
      votes: {},
      totalVotes: 0,
      ownAnswerId: null,
      canVote: true,
      canEnd: true
    }
    expect(isEditable(makeMessage({ isOwn: true, poll }))).toBe(false)
  })
})
