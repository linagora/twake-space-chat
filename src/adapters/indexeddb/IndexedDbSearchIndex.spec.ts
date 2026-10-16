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
const KEY = new Uint8Array(32).fill(7)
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
    const index = new IndexedDbSearchIndex('test', KEY, new IDBFactory())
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
    const index = new IndexedDbSearchIndex('test', KEY, new IDBFactory())
    await index.saveEntries([entry('$1', '!a', 1)])
    await index.saveEntries([{ ...entry('$1', '!a', 1), text: 'agenda' }])

    expect(await index.fetchMatches('!a', BUDGET)).toEqual([])
  })

  it('keeps the text of the messages sealed, with no key beside them', async () => {
    const factory = new IDBFactory()
    const index = new IndexedDbSearchIndex('test', KEY, factory)
    await index.saveEntries([
      { ...entry('$1', '!a', 1), text: 'the secret budget', senderName: 'Ada' }
    ])
    await index.close()

    const records = await readRaw(factory, 'test', 'messages')
    const stored = JSON.stringify(records, (_, value: unknown) =>
      value instanceof ArrayBuffer || ArrayBuffer.isView(value)
        ? Buffer.from(value as ArrayBuffer).toString('latin1')
        : value
    )

    expect(records).toHaveLength(1)
    expect(stored).not.toContain('secret budget')
    expect(stored).not.toContain('Ada')
    expect(stored).toContain('"roomId":"!a"')
  })

  it('reads again what it sealed in an earlier session, with the same key', async () => {
    const factory = new IDBFactory()
    const first = new IndexedDbSearchIndex('test', KEY, factory)
    await first.saveEntries([entry('$1', '!a', 1)])
    await first.close()

    const second = new IndexedDbSearchIndex('test', KEY, factory)

    expect(
      (await second.fetchMatches('!a', BUDGET)).map(match => match.text)
    ).toEqual(['budget $1'])
  })

  it('skips what another key sealed, and drops the index of version 2', async () => {
    const factory = new IDBFactory()
    const first = new IndexedDbSearchIndex('test', KEY, factory)
    await first.saveEntries([entry('$1', '!a', 1)])
    await first.close()

    const other = new IndexedDbSearchIndex(
      'test',
      new Uint8Array(32).fill(9),
      factory
    )

    expect(await other.fetchMatches('!a', BUDGET)).toEqual([])
    await other.close()
    // An index of version 2 had a store of keys of its own
    await new Promise<void>((resolve, reject) => {
      const open = factory.open('old', 2)
      open.onupgradeneeded = () => {
        open.result.createObjectStore('messages', { keyPath: 'messageId' })
        open.result.createObjectStore('keys')
      }
      open.onsuccess = () => {
        open.result.close()
        resolve()
      }
      open.onerror = () => {
        reject(open.error ?? new Error('cannot open'))
      }
    })
    const upgraded = new IndexedDbSearchIndex('old', KEY, factory)
    await upgraded.close()
    const names = await new Promise<string[]>(resolve => {
      const open = factory.open('old')
      open.onsuccess = () => {
        const found = [...open.result.objectStoreNames]
        open.result.close()
        resolve(found)
      }
    })
    expect(names).toEqual(['messages'])
  })
})
