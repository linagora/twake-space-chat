import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  matchesFilter,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

const STORE = 'messages'
const KEYS = 'keys'
const KEY_ID = 'index'
const BY_ROOM = 'roomId'
const IV_BYTES = 12

/** What rests in IndexedDB: the ids in clear, to find and delete; the rest sealed. */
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

/**
 * The search index in the IndexedDB of the browser, one database per account
 * and device; it goes with the other stores at sign-out (D21).
 *
 * Encrypted at rest: each entry is sealed with AES-GCM under a key made on
 * the device and kept in the same database as a non-extractable `CryptoKey`,
 * so that a copy of the browser profile holds the text of no message. The
 * room and message ids stay in clear: they are what the index looks up and
 * deletes by, and they name nothing.
 */
export class IndexedDbSearchIndex implements SearchIndex {
  readonly #database: Promise<IDBDatabase>
  readonly #key: Promise<CryptoKey>
  readonly #crypto: SubtleCrypto

  constructor(
    name: string,
    factory: IDBFactory = indexedDB,
    subtle: SubtleCrypto = crypto.subtle
  ) {
    this.#crypto = subtle
    const open = factory.open(name, 2)
    open.onupgradeneeded = () => {
      // Version 1 kept the messages in clear: they are dropped, the index
      // fills again as messages are read
      if (open.result.objectStoreNames.contains(STORE)) {
        open.result.deleteObjectStore(STORE)
      }
      const store = open.result.createObjectStore(STORE, {
        keyPath: 'messageId'
      })
      store.createIndex(BY_ROOM, 'roomId')
      open.result.createObjectStore(KEYS)
    }
    this.#database = request(open).then(database => {
      // Another tab (or the sign-out) wants the database gone: let it go
      database.onversionchange = () => {
        database.close()
      }
      return database
    })
    this.#key = this.#loadKey()
  }

  /** The key of the index, made at the first use and never exported. */
  async #loadKey(): Promise<CryptoKey> {
    const database = await this.#database
    const found = (await request(
      database.transaction(KEYS, 'readonly').objectStore(KEYS).get(KEY_ID)
    )) as CryptoKey | undefined
    if (found) return found
    const key = await this.#crypto.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
    const transaction = database.transaction(KEYS, 'readwrite')
    transaction.objectStore(KEYS).put(key, KEY_ID)
    await done(transaction)
    return key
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
    // ponytail: reads the whole room (the whole index for Spotchat) then
    // filters; a word index if hundreds of thousands of messages make it slow (it would have to be
    // sealed too: the words of a message tell as much as the message)
    const store = transaction.objectStore(STORE)
    const sealed = (await request(
      roomId === null ? store.getAll() : store.index(BY_ROOM).getAll(roomId)
    )) as SealedEntry[]
    const entries = await Promise.all(sealed.map(entry => this.#open(entry)))
    return entries
      .filter(entry => matchesFilter(entry, filter))
      .sort((a, b) => b.sentAt - a.sentAt)
  }

  /** Lets go of the database, so that it can be deleted. */
  async close(): Promise<void> {
    ;(await this.#database).close()
  }
}
