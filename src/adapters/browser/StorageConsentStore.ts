import { type ConsentStore } from '@/application/ports/ConsentStore'

const KEY = 'twake-chat.analytics-consent'

/** The analytics choice in web storage: one per browser, not per account. */
export class StorageConsentStore implements ConsentStore {
  readonly #storage: Storage

  constructor(storage: Storage) {
    this.#storage = storage
  }

  read(): boolean | null {
    try {
      const value = this.#storage.getItem(KEY)
      return value === null ? null : value === 'granted'
    } catch {
      // Blocked storage: ask again, never assume a yes
      return null
    }
  }

  write(isGranted: boolean): void {
    try {
      this.#storage.setItem(KEY, isGranted ? 'granted' : 'refused')
    } catch {
      // The choice holds for this page; it is asked again next time
    }
  }
}
