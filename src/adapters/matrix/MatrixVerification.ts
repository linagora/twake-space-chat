import { type MatrixClient } from 'matrix-js-sdk'
import {
  CryptoEvent,
  VerificationPhase,
  VerificationRequestEvent,
  VerifierEvent,
  type ShowQrCodeCallbacks,
  type ShowSasCallbacks,
  type VerificationRequest,
  type Verifier
} from 'matrix-js-sdk/lib/crypto-api'

import { type VerificationError } from '@/application/ports/Encryption'
import { type Verification } from '@/application/ports/Verification'
import { type DeviceVerification, type UserTrust } from '@/domain/encryption'
import { type Result } from '@/domain/result'

const SAS = 'm.sas.v1'
const QR_SCAN = 'm.qr_code.scan.v1'
const QR_SHOW = 'm.qr_code.show.v1'

/** A person asks, and nothing was answered yet (not a request of the past). */
function isAsking(request: VerificationRequest): boolean {
  return !request.initiatedByMe && request.phase === VerificationPhase.Requested
}

/**
 * What to compare once the SDK shows a short auth string: the emojis, or the
 * three numbers when the other device negotiated only the decimal one (the
 * Flutter client on macOS or Windows). The SDK passes the numbers on as the spec has them, 1000
 * to 9191 (vodozemac `bytes_to_decimal`): no offset to add. Null while it
 * shows neither.
 */
function comparisonOf(
  sas:
    | { emoji?: [string, string][]; decimal?: [number, number, number] }
    | undefined
): DeviceVerification | null {
  if (sas?.emoji?.length) {
    return {
      phase: 'comparing',
      emojis: sas.emoji.map(([symbol, name]) => ({ symbol, name })),
      qrCode: null
    }
  }
  return sas?.decimal
    ? { phase: 'comparing', emojis: [], qrCode: null, decimals: sas.decimal }
    : null
}

/**
 * Interactive verification between two devices of the user: this device
 * shows a QR code the other scans, or both compare emojis (SAS). With a
 * person, only the emojis. One at a
 * time: a second request while one runs is ignored, as other clients do.
 */
export class MatrixVerification implements Verification {
  readonly #client: MatrixClient
  readonly #listeners = new Set<() => void>()
  #request: VerificationRequest | null = null
  #verifier: Verifier | null = null
  #sas: ShowSasCallbacks | null = null
  #reciprocate: ShowQrCodeCallbacks | null = null
  #qrCode: Uint8Array | null = null
  /** This device scanned the code of the other one, which confirms. */
  #hasScanned = false
  #isReady = false
  /** Asked of every other device of the user, not of one. */
  #isBroadcast = false
  readonly #onDone: () => Promise<void>

  constructor(
    client: MatrixClient,
    /** Run once this device is verified: fetch the secrets, the backup. */
    onDone: () => Promise<void>
  ) {
    this.#client = client
    this.#onDone = onDone
    client.on(CryptoEvent.VerificationRequestReceived, request => {
      if (
        !this.#isRunning() &&
        (request.isSelfVerification || isAsking(request))
      )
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

  #follow(request: VerificationRequest, isBroadcast = false): void {
    this.#request = request
    this.#isBroadcast = isBroadcast
    this.#verifier = null
    this.#sas = null
    this.#reciprocate = null
    this.#qrCode = null
    this.#hasScanned = false
    this.#isReady = false
    const onChange = (): void => {
      if (request.phase === VerificationPhase.Ready && !this.#isReady) {
        this.#isReady = true
        void this.#offerQrCode(request)
      }
      const verifier = request.verifier
      if (verifier && !verifier.hasBeenCancelled && this.#verifier === null) {
        this.#verifier = verifier
        verifier.once(VerifierEvent.ShowSas, sas => {
          this.#sas = sas
          this.#notify()
        })
        // The other device scanned our code: the user confirms it succeeded
        verifier.once(VerifierEvent.ShowReciprocateQr, callbacks => {
          this.#reciprocate = callbacks
          this.#notify()
        })
        verifier.verify().catch(() => undefined)
      }
      if (request.phase === VerificationPhase.Done) {
        request.off(VerificationRequestEvent.Change, onChange)
        // Trusting a person fetches no secret
        void (
          request.isSelfVerification ? this.#onDone() : Promise.resolve()
        ).finally(() => {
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

  /**
   * Both devices agreed: show a code when the other one can scan it (and
   * this device holds the keys the code needs). Without a code, the one who
   * asked starts the emojis, unless the other device can show a code of its
   * own; the user may ask for the emojis at any time.
   */
  async #offerQrCode(request: VerificationRequest): Promise<void> {
    const code =
      request.isSelfVerification && request.otherPartySupportsMethod(QR_SCAN)
        ? await request.generateQRCode().catch(() => undefined)
        : undefined
    if (code) {
      this.#qrCode = new Uint8Array(code)
    } else if (
      request.initiatedByMe &&
      (!request.isSelfVerification ||
        !request.otherPartySupportsMethod(QR_SHOW))
    ) {
      await request.startVerification(SAS).catch(() => undefined)
    }
    this.#notify()
  }

  subscribeVerification(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  fetchVerification(): Promise<DeviceVerification | null> {
    return Promise.resolve(this.#currentVerification())
  }

  #currentVerification(): DeviceVerification | null {
    const request = this.#request
    const state = this.#phaseOf()
    return request && state && !request.isSelfVerification
      ? { ...state, peer: request.otherUserId }
      : state
  }

  #phaseOf(): DeviceVerification | null {
    const request = this.#request
    if (!request) return null
    const idle = { emojis: [], qrCode: null } as const
    // Scanned here: the other device confirms, whatever the SDK calls the
    // phase meanwhile
    if (
      this.#hasScanned &&
      request.phase !== VerificationPhase.Done &&
      request.phase !== VerificationPhase.Cancelled
    ) {
      return { phase: 'scanned', ...idle }
    }
    switch (request.phase) {
      case VerificationPhase.Done:
        return { phase: 'done', ...idle }
      case VerificationPhase.Cancelled:
        return { phase: 'cancelled', ...idle }
      case VerificationPhase.Requested:
        return {
          phase: !request.initiatedByMe
            ? 'incoming'
            : // Asked of every other device: no one may ever answer
              this.#isBroadcast
              ? 'asking'
              : 'waiting',
          ...idle
        }
      case VerificationPhase.Ready:
        if (!this.#isReady) return { phase: 'waiting', ...idle }
        return this.#qrCode
          ? { phase: 'showing_qr', emojis: [], qrCode: this.#qrCode }
          : {
              phase: request.isSelfVerification ? 'choosing' : 'waiting',
              ...idle
            }
      default: {
        if (this.#reciprocate) return { phase: 'qr_scanned', ...idle }
        return comparisonOf(this.#sas?.sas) ?? { phase: 'waiting', ...idle }
      }
    }
  }

  async saveVerificationRequest(
    deviceId: string | null
  ): Promise<Result<VerificationError>> {
    const crypto = this.#client.getCrypto()
    const userId = this.#client.getUserId()
    if (!crypto || !userId) return { ok: false, error: 'request_failed' }
    try {
      // The SDK asks only the devices the identity signed, and waits as
      // well when there is none
      if (!deviceId && !(await this.#hasOtherSignedDevice(userId))) {
        return { ok: false, error: 'no_other_device' }
      }
      this.#follow(
        deviceId
          ? await crypto.requestDeviceVerification(userId, deviceId)
          : await crypto.requestOwnUserVerification(),
        !deviceId
      )
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveUserVerificationRequest(
    userId: string,
    roomId: string
  ): Promise<Result<VerificationError>> {
    const crypto = this.#client.getCrypto()
    if (!crypto || this.#isRunning())
      return { ok: false, error: 'request_failed' }
    try {
      this.#follow(await crypto.requestVerificationDM(userId, roomId))
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async fetchUserTrust(userId: string): Promise<UserTrust> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return 'unavailable'
    try {
      if (
        (
          await crypto.getUserVerificationStatus(userId)
        ).isCrossSigningVerified()
      ) {
        return 'verified'
      }
      // Signing a person needs the user-signing key, which a device holds
      // once it has the identity of the user; the person needs an identity
      const keys = (await crypto.getCrossSigningStatus())
        .privateKeysCachedLocally
      return keys.userSigningKey &&
        (await crypto.userHasCrossSigningKeys(userId, true))
        ? 'unverified'
        : 'unavailable'
    } catch {
      return 'unavailable'
    }
  }

  async #hasOtherSignedDevice(userId: string): Promise<boolean> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return false
    const devices = (await crypto.getUserDeviceInfo([userId], true)).get(userId)
    for (const deviceId of devices?.keys() ?? []) {
      if (deviceId === this.#client.getDeviceId()) continue
      const status = await crypto.getDeviceVerificationStatus(userId, deviceId)
      if (status?.signedByOwner) return true
    }
    return false
  }

  async saveVerificationAccept(): Promise<Result<VerificationError>> {
    if (!this.#request) return { ok: false, error: 'no_verification' }
    try {
      await this.#request.accept()
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveEmojiStart(): Promise<Result<VerificationError>> {
    const request = this.#request
    if (request?.phase !== VerificationPhase.Ready) {
      return { ok: false, error: 'no_verification' }
    }
    try {
      await request.startVerification(SAS)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveEmojiComparison(
    isSame: boolean
  ): Promise<Result<VerificationError>> {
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

  saveScanConfirmation(isOk: boolean): Promise<Result<VerificationError>> {
    const callbacks = this.#reciprocate
    if (!callbacks) {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    // No success on the other device: someone may be in the middle
    if (isOk) callbacks.confirm()
    else callbacks.cancel()
    return Promise.resolve({ ok: true })
  }

  /**
   * The camera read the code of the other device: its bytes go to the SDK,
   * which checks the keys they carry; the other device then confirms.
   */
  async saveScannedCode(code: Uint8Array): Promise<Result<VerificationError>> {
    const request = this.#request
    if (request?.phase !== VerificationPhase.Ready || this.#verifier) {
      return { ok: false, error: 'no_verification' }
    }
    try {
      const verifier = await request.scanQRCode(new Uint8ClampedArray(code))
      this.#verifier = verifier
      this.#hasScanned = true
      this.#notify()
      verifier.verify().catch(() => undefined)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveVerificationCancel(): Promise<void> {
    const request = this.#request
    if (request && this.#isRunning()) {
      await request.cancel().catch(() => undefined)
    }
    this.#request = null
    this.#verifier = null
    this.#sas = null
    this.#reciprocate = null
    this.#qrCode = null
    this.#hasScanned = false
    this.#notify()
  }
}
