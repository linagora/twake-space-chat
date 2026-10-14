import { aMessage } from '@/test/builders'

import {
  isAfterDeletion,
  isChatHidden,
  readDeletedChats,
  withoutDeleted
} from './deletedChats'

const DELETED = { '!a': { before_ts: 100 } }

describe('deletedChats', () => {
  it('reads only well-formed entries', () => {
    expect(
      readDeletedChats({ '!a': { before_ts: 5 }, '!b': 'x', '!c': {} })
    ).toEqual({ '!a': { before_ts: 5 } })
    expect(readDeletedChats(undefined)).toEqual({})
  })

  it('hides a room until something newer arrives', () => {
    expect(isChatHidden(DELETED, '!a', 100)).toBe(true)
    expect(isChatHidden(DELETED, '!a', 101)).toBe(false)
    expect(isChatHidden(DELETED, '!other', 0)).toBe(false)
  })

  it('tells what is newer than the deletion', () => {
    expect(isAfterDeletion(DELETED, '!a', 100)).toBe(false)
    expect(isAfterDeletion(DELETED, '!a', 101)).toBe(true)
    expect(isAfterDeletion(DELETED, '!other', 0)).toBe(true)
  })

  it('keeps the messages sent after the deletion only', () => {
    const messages = [50, 100, 150].map(sentAt =>
      aMessage({ id: `$${String(sentAt)}`, sentAt })
    )
    expect(withoutDeleted(DELETED, '!a', messages).map(m => m.id)).toEqual([
      '$150'
    ])
    expect(withoutDeleted(DELETED, '!other', messages)).toHaveLength(3)
  })
})
