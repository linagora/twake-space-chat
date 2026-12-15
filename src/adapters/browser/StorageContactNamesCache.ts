import { type ContactNamesCache } from '@/application/ports/ContactNamesCache'
import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

const PREFIX = STORAGE_KEYS.contactNames

/** The names of the contacts in the storage of the browser, per account. */
export class StorageContactNamesCache implements ContactNamesCache {
  readonly #storage: Storage
  readonly #key: string

  constructor(storage: Storage, accountKey: string) {
    this.#storage = storage
    this.#key = PREFIX + accountKey
  }

  read(): ReadonlyMap<string, string> | null {
    try {
      const raw = this.#storage.getItem(this.#key)
      const parsed: unknown = raw === null ? null : JSON.parse(raw)
      if (!isRecord(parsed)) return null
      return new Map(
        Object.entries(parsed).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      )
    } catch (error) {
      ignoreExpected(error, 'damaged or blocked storage reads as no copy')
      return null
    }
  }

  write(names: ReadonlyMap<string, string>): void {
    try {
      this.#storage.setItem(
        this.#key,
        JSON.stringify(Object.fromEntries(names))
      )
    } catch (error) {
      ignoreExpected(
        error,
        'a full or blocked storage only loses the head start'
      )
      // A full or blocked storage only loses the head start of the next reload
    }
  }
}

/** Forgets the names of the contacts of an account: at its sign-out. */
export function clearContactNamesCache(
  storage: Pick<Storage, 'removeItem'>,
  accountKey: string
): void {
  storage.removeItem(PREFIX + accountKey)
}
