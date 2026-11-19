/**
 * Holds the recovery key for the time of one verification: the SDK asks for
 * it through a callback, and it is never kept (twake-react-app section 8: no
 * secret in web storage). The id of the storage key it opens, when known, is
 * the one answered: a secret may be stored under several keys.
 */
export class RecoveryKeyHolder {
  #key: Uint8Array | null = null
  #keyId: string | null = null

  hold(key: Uint8Array, keyId?: string | null): void {
    this.#key = key
    this.#keyId = keyId ?? null
  }

  forget(): void {
    this.#key = null
    this.#keyId = null
  }

  /** The `getSecretStorageKey` callback of the SDK. */
  readonly getSecretStorageKey = (opts: {
    keys: Record<string, unknown>
  }): Promise<[string, Uint8Array<ArrayBuffer>] | null> => {
    // A key known to open one storage key is never given for another: a write
    // under the default key would replace the secret with a wrong encryption
    if (this.#keyId !== null && !(this.#keyId in opts.keys)) {
      return Promise.resolve(null)
    }
    const keyId = this.#keyId ?? Object.keys(opts.keys)[0]
    return Promise.resolve(
      this.#key && keyId ? [keyId, new Uint8Array(this.#key)] : null
    )
  }
}
