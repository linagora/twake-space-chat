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

  readonly getSecretStorageKey = (opts: {
    keys: Record<string, unknown>
  }): Promise<[string, Uint8Array<ArrayBuffer>] | null> => {
    if (this.#keyId !== null && !(this.#keyId in opts.keys)) {
      return Promise.resolve(null)
    }
    const keyId = this.#keyId ?? Object.keys(opts.keys)[0]
    return Promise.resolve(
      this.#key && keyId ? [keyId, new Uint8Array(this.#key)] : null
    )
  }
}
