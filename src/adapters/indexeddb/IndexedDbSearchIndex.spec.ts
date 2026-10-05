import { IDBFactory } from 'fake-indexeddb'

import { type IndexedMessage } from '@/domain/search'

import { IndexedDbSearchIndex } from './IndexedDbSearchIndex'

const entry = (
  messageId: string,
  roomId: string,
  sentAt: number
): IndexedMessage => ({
  roomId,
  messageId,
  senderId: '@pierre:t',
  senderName: 'Pierre',
  text: `budget ${messageId}`,
  sentAt,
  hasFile: false
})
const BUDGET = { query: 'budget', senderId: null, since: null, hasFile: false }

describe('IndexedDbSearchIndex', () => {
  it('finds the messages of one room, newest first, and forgets a deleted one', async () => {
    const index = new IndexedDbSearchIndex('test', new IDBFactory())
    await index.saveEntries([
      entry('$1', '!a', 1),
      entry('$2', '!a', 2),
      entry('$3', '!b', 3)
    ])
    await index.deleteEntry('$1')

    const matches = await index.fetchMatches('!a', BUDGET)

    expect(matches.map(match => match.messageId)).toEqual(['$2'])
  })

  it('replaces an edited message instead of keeping both', async () => {
    const index = new IndexedDbSearchIndex('test', new IDBFactory())
    await index.saveEntries([entry('$1', '!a', 1)])
    await index.saveEntries([{ ...entry('$1', '!a', 1), text: 'agenda' }])

    expect(await index.fetchMatches('!a', BUDGET)).toEqual([])
  })
})
