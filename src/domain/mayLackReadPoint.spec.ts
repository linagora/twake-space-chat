import { aMessage } from '@/test/builders'

import { mayLackReadPoint, type Message } from './message'

// A room opens: it asks for older messages only when it may not hold where
// the user stopped (their read receipt or own last message); a room with
// nothing to load asks nothing and waits for nothing (Dxxx, 2026-11-27)

const theirs = (id: string): Message => aMessage({ id })
const mine = (id: string): Message => aMessage({ id, isOwn: true })

const view = (
  messages = [theirs('$1'), theirs('$2')],
  { hasOlderMessages = true, hasNewerMessages = false } = {}
): Parameters<typeof mayLackReadPoint>[0] => ({
  messages,
  hasOlderMessages,
  hasNewerMessages
})

describe('mayLackReadPoint', () => {
  it.each([
    ['every message held is unread', 2],
    ['more are unread than are held', 7]
  ])('loads when %s and older ones exist', (_what, unread) => {
    expect(mayLackReadPoint(view(), unread)).toBe(true)
  })

  it('loads nothing when a message held is already read', () => {
    expect(mayLackReadPoint(view(), 1)).toBe(false)
  })

  it('loads nothing when nothing is unread', () => {
    expect(mayLackReadPoint(view(), 0)).toBe(false)
  })

  it('loads nothing when the room is held from its start', () => {
    expect(
      mayLackReadPoint(view(undefined, { hasOlderMessages: false }), 2)
    ).toBe(false)
  })

  it('does not count the own messages as unread', () => {
    const messages = [theirs('$1'), theirs('$2'), mine('$3')]

    expect(mayLackReadPoint(view(messages), 2)).toBe(true)
    expect(mayLackReadPoint(view(messages), 1)).toBe(false)
  })

  it('loads nothing when the own last message of the user is held, all after it unread', () => {
    const messages = [mine('$1'), theirs('$2'), theirs('$3')]

    expect(mayLackReadPoint(view(messages), 2)).toBe(false)
  })

  it('loads for a view far back with unread messages, whatever it holds', () => {
    const far = view(undefined, { hasNewerMessages: true })

    expect(mayLackReadPoint(far, 1)).toBe(true)
    expect(mayLackReadPoint(far, 0)).toBe(false)
  })
})
