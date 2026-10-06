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

/** Every record of a store, as IndexedDB keeps it. */
function readRaw(
  factory: IDBFactory,
  name: string,
  store: string
): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const open = factory.open(name)
    open.onerror = () => {
      reject(open.error ?? new Error('cannot open'))
    }
    open.onsuccess = () => {
      const request = open.result.transaction(store).objectStore(store).getAll()
      request.onsuccess = () => {
        open.result.close()
        resolve(request.result as unknown[])
      }
    }
  })
}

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

  it('keeps the text of the messages sealed, under a key that cannot leave', async () => {
    const factory = new IDBFactory()
    const index = new IndexedDbSearchIndex('test', factory)
    await index.saveEntries([
      { ...entry('$1', '!a', 1), text: 'the secret budget', senderName: 'Ada' }
    ])
    await index.close()

    const records = await readRaw(factory, 'test', 'messages')
    const keys = (await readRaw(factory, 'test', 'keys')) as CryptoKey[]
    const stored = JSON.stringify(records, (_, value: unknown) =>
      value instanceof ArrayBuffer || ArrayBuffer.isView(value)
        ? Buffer.from(value as ArrayBuffer).toString('latin1')
        : value
    )

    expect(records).toHaveLength(1)
    expect(stored).not.toContain('secret budget')
    expect(stored).not.toContain('Ada')
    expect(stored).toContain('"roomId":"!a"')
    expect(keys[0]?.extractable).toBe(false)
  })

  it('reads again what it sealed in an earlier session, with the key it kept', async () => {
    const factory = new IDBFactory()
    const first = new IndexedDbSearchIndex('test', factory)
    await first.saveEntries([entry('$1', '!a', 1)])
    await first.close()

    const second = new IndexedDbSearchIndex('test', factory)

    expect(
      (await second.fetchMatches('!a', BUDGET)).map(match => match.text)
    ).toEqual(['budget $1'])
  })
})
