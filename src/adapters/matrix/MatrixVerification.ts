import { type MatrixClient } from 'matrix-js-sdk'
import {
  CryptoEvent,
  VerificationPhase,
  VerificationRequestEvent,
  VerifierEvent,
  type ShowSasCallbacks,
  type VerificationRequest
} from 'matrix-js-sdk/lib/crypto-api'

import { type VerificationError } from '@/application/ports/Encryption'
import { type DeviceVerification } from '@/domain/encryption'
import { type Result } from '@/domain/result'

const SAS = 'm.sas.v1'

/**
 * Interactive verification between two devices of the user, by comparing
 * emojis (SAS). One at a time: a second request while one runs is ignored,
 * as other clients do.
 */
export class MatrixVerification {
  readonly #client: MatrixClient
  readonly #listeners = new Set<() => void>()
  #request: VerificationRequest | null = null
  #sas: ShowSasCallbacks | null = null
  readonly #onDone: () => Promise<void>

  constructor(
    client: MatrixClient,
    /** Run once this device is verified: fetch the secrets, the backup. */
    onDone: () => Promise<void>
  ) {
    this.#client = client
    this.#onDone = onDone
    client.on(CryptoEvent.VerificationRequestReceived, request => {
      if (request.isSelfVerification && !this.#isRunning())
        this.#follow(request)
    })
  }

  #isRunning(): boolean {
    const phase = this.#request?.phase
    return (
      phase !== undefined &&
      phase !== VerificationPhase.Done &&
      phase !== VerificationPhase.Cancelled
    )
  }

  #notify(): void {
    this.#listeners.forEach(listener => {
      listener()
    })
  }

  #follow(request: VerificationRequest): void {
    this.#request = request
    this.#sas = null
    const onChange = (): void => {
      // The one who asked starts the emoji comparison once the other is ready
      if (request.phase === VerificationPhase.Ready && request.initiatedByMe) {
        request.startVerification(SAS).catch(() => undefined)
      }
      const verifier = request.verifier
      if (verifier && !verifier.hasBeenCancelled && this.#sas === null) {
        verifier.once(VerifierEvent.ShowSas, sas => {
          this.#sas = sas
          this.#notify()
        })
        verifier.verify().catch(() => undefined)
      }
      if (request.phase === VerificationPhase.Done) {
        request.off(VerificationRequestEvent.Change, onChange)
        void this.#onDone().finally(() => {
          this.#notify()
        })
      }
      if (request.phase === VerificationPhase.Cancelled) {
        request.off(VerificationRequestEvent.Change, onChange)
      }
      this.#notify()
    }
    request.on(VerificationRequestEvent.Change, onChange)
    onChange()
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  fetch(): DeviceVerification | null {
    const request = this.#request
    if (!request) return null
    switch (request.phase) {
      case VerificationPhase.Done:
        return { phase: 'done', emojis: [] }
      case VerificationPhase.Cancelled:
        return { phase: 'cancelled', emojis: [] }
      case VerificationPhase.Requested:
        return {
          phase: request.initiatedByMe ? 'waiting' : 'incoming',
          emojis: []
        }
      default: {
        const emojis = this.#sas?.sas.emoji ?? []
        return emojis.length > 0
          ? {
              phase: 'comparing',
              emojis: emojis.map(([symbol, name]) => ({ symbol, name }))
            }
          : { phase: 'waiting', emojis: [] }
      }
    }
  }

  async request(deviceId: string | null): Promise<Result<VerificationError>> {
    const crypto = this.#client.getCrypto()
    const userId = this.#client.getUserId()
    if (!crypto || !userId) return { ok: false, error: 'request_failed' }
    try {
      this.#follow(
        deviceId
          ? await crypto.requestDeviceVerification(userId, deviceId)
          : await crypto.requestOwnUserVerification()
      )
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async accept(): Promise<Result<VerificationError>> {
    if (!this.#request) return { ok: false, error: 'no_verification' }
    try {
      await this.#request.accept()
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async compare(isSame: boolean): Promise<Result<VerificationError>> {
    const sas = this.#sas
    if (!sas) return { ok: false, error: 'no_verification' }
    if (!isSame) {
      // Different emojis: someone may be in the middle; nothing is trusted
      sas.mismatch()
      return { ok: true }
    }
    try {
      await sas.confirm()
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async cancel(): Promise<void> {
    const request = this.#request
    if (request && this.#isRunning()) {
      await request.cancel().catch(() => undefined)
    }
    this.#request = null
    this.#sas = null
    this.#notify()
  }
}
