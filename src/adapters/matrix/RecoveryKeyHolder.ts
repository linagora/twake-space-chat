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
    const keyId =
      this.#keyId !== null && this.#keyId in opts.keys
        ? this.#keyId
        : Object.keys(opts.keys)[0]
    return Promise.resolve(
      this.#key && keyId ? [keyId, new Uint8Array(this.#key)] : null
    )
  }
}
