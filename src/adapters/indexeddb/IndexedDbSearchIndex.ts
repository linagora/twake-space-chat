import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  matchesFilter,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

const STORE = 'messages'
const BY_ROOM = 'roomId'
const IV_BYTES = 12

interface SealedEntry {
  messageId: string
  roomId: string
  iv: Uint8Array<ArrayBuffer>
  sealed: ArrayBuffer
}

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

export class IndexedDbSearchIndex implements SearchIndex {
  readonly #database: Promise<IDBDatabase>
  readonly #key: Promise<CryptoKey>
  readonly #crypto: SubtleCrypto

  constructor(
    name: string,
    key: Uint8Array,
    factory: IDBFactory = indexedDB,
    subtle: SubtleCrypto = crypto.subtle
  ) {
    this.#crypto = subtle
    const open = factory.open(name, 3)
    open.onupgradeneeded = () => {
      if (open.result.objectStoreNames.contains('keys')) {
        open.result.deleteObjectStore('keys')
      }
      if (open.result.objectStoreNames.contains(STORE)) {
        open.result.deleteObjectStore(STORE)
      }
      const store = open.result.createObjectStore(STORE, {
        keyPath: 'messageId'
      })
      store.createIndex(BY_ROOM, 'roomId')
    }
    this.#database = request(open).then(database => {
      database.onversionchange = () => {
        database.close()
      }
      return database
    })
    this.#key = subtle.importKey(
      'raw',
      key as Uint8Array<ArrayBuffer>,
      'AES-GCM',
      false,
      ['encrypt', 'decrypt']
    )
  }

  async #seal(entry: IndexedMessage): Promise<SealedEntry> {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
    const sealed = await this.#crypto.encrypt(
      { name: 'AES-GCM', iv },
      await this.#key,
      new TextEncoder().encode(JSON.stringify(entry))
    )
    return { messageId: entry.messageId, roomId: entry.roomId, iv, sealed }
  }

  async #open(entry: SealedEntry): Promise<IndexedMessage> {
    const plain = await this.#crypto.decrypt(
      { name: 'AES-GCM', iv: entry.iv },
      await this.#key,
      entry.sealed
    )
    return JSON.parse(new TextDecoder().decode(plain)) as IndexedMessage
  }

  async saveEntries(entries: readonly IndexedMessage[]): Promise<void> {
    if (entries.length === 0) return
    const sealed = await Promise.all(entries.map(entry => this.#seal(entry)))
    const transaction = (await this.#database).transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    sealed.forEach(entry => store.put(entry))
    await done(transaction)
  }

  async deleteEntry(messageId: string): Promise<void> {
    const transaction = (await this.#database).transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).delete(messageId)
    await done(transaction)
  }

  async fetchMatches(
    roomId: string | null,
    filter: SearchFilter
  ): Promise<readonly IndexedMessage[]> {
    const transaction = (await this.#database).transaction(STORE, 'readonly')
    const store = transaction.objectStore(STORE)
    const sealed = (await request(
      roomId === null ? store.getAll() : store.index(BY_ROOM).getAll(roomId)
    )) as SealedEntry[]
    const entries = await Promise.all(
      sealed.map(entry => this.#open(entry).catch(() => null))
    )
    return entries
      .filter((entry): entry is IndexedMessage => entry !== null)
      .filter(entry => matchesFilter(entry, filter))
      .sort((a, b) => b.sentAt - a.sentAt)
  }

  async close(): Promise<void> {
    ;(await this.#database).close()
  }
}
