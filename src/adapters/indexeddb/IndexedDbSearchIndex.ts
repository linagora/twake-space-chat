import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  matchesFilter,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

const STORE = 'messages'
const BY_ROOM = 'roomId'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      resolve(req.result)
    }
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB request failed'))
    }
  })
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    }
  })
}

/**
 * The search index in the IndexedDB of the browser, one database per account
 * and device; it goes with the other stores at sign-out.
 */
export class IndexedDbSearchIndex implements SearchIndex {
  readonly #database: Promise<IDBDatabase>

  constructor(name: string, factory: IDBFactory = indexedDB) {
    const open = factory.open(name, 1)
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore(STORE, {
        keyPath: 'messageId'
      })
      store.createIndex(BY_ROOM, 'roomId')
    }
    this.#database = request(open)
  }

  async saveEntries(entries: readonly IndexedMessage[]): Promise<void> {
    if (entries.length === 0) return
    const transaction = (await this.#database).transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    entries.forEach(entry => store.put(entry))
    await done(transaction)
  }

  async deleteEntry(messageId: string): Promise<void> {
    const transaction = (await this.#database).transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).delete(messageId)
    await done(transaction)
  }

  async fetchMatches(
    roomId: string,
    filter: SearchFilter
  ): Promise<readonly IndexedMessage[]> {
    const transaction = (await this.#database).transaction(STORE, 'readonly')
    // ponytail: reads the whole room then filters; a word index if rooms of
    // hundreds of thousands of messages make it slow
    const entries = (await request(
      transaction.objectStore(STORE).index(BY_ROOM).getAll(roomId)
    )) as IndexedMessage[]
    return entries
      .filter(entry => matchesFilter(entry, filter))
      .sort((a, b) => b.sentAt - a.sentAt)
  }
}
