import { IDBFactory } from 'fake-indexeddb'

import { type IndexedMessage } from '@/domain/search'

import { IndexedDbSearchIndex } from './IndexedDbSearchIndex'
import {
  serveSearchIndex,
  WorkerSearchIndex,
  type MessagePortLike,
  type SearchIndexInit
} from './searchIndexWorker'

const entry = (messageId: string, text: string): IndexedMessage => ({
  roomId: '!a',
  messageId,
  senderId: '@pierre:t',
  senderName: 'Pierre',
  text,
  sentAt: 1,
  hasFile: false
})
const KEY = new Uint8Array(32).fill(3)
const COFFEE = { query: 'coffee', senderId: null, since: null, hasFile: false }

/** Both ends of a real message channel, as the worker and the page have. */
function channel(): { page: MessagePortLike; worker: MessagePortLike } {
  const { port1, port2 } = new MessageChannel()
  port1.start()
  port2.start()
  channels.push(port1, port2)
  return { page: port1, worker: port2 }
}
const channels: MessagePort[] = []
// An open port keeps the process alive
afterEach(() => {
  channels.splice(0).forEach(port => {
    port.close()
  })
})

describe('the search index behind a worker', () => {
  it('indexes, searches and deletes through the messages of the port', async () => {
    const { page, worker } = channel()
    const factory = new IDBFactory()
    // As the worker entry does: the first message names the database
    worker.addEventListener('message', event => {
      const init = event.data as Partial<SearchIndexInit>
      if (init.method === 'init' && init.name && init.key) {
        serveSearchIndex(
          worker,
          new IndexedDbSearchIndex(init.name, init.key, factory)
        )
      }
    })
    const index = new WorkerSearchIndex(page, 'test', KEY)

    await index.saveEntries([entry('$1', 'coffee?'), entry('$2', 'tea')])
    await index.deleteEntry('$2')
    const matches = await index.fetchMatches('!a', COFFEE)
    await index.close()

    expect(matches.map(match => match.messageId)).toEqual(['$1'])
  })

  it('turns a failure of the index into a rejection on the page side', async () => {
    const { page, worker } = channel()
    serveSearchIndex(worker, {
      saveEntries: () => Promise.reject(new Error('disk full')),
      deleteEntry: () => Promise.resolve(),
      fetchMatches: () => Promise.resolve([])
    })

    await expect(
      new WorkerSearchIndex(page, 'test', KEY).saveEntries([entry('$1', 'x')])
    ).rejects.toThrow('disk full')
  })
})
