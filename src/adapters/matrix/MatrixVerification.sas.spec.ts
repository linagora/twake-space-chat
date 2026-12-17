import { type MatrixClient } from 'matrix-js-sdk'
import {
  CryptoEvent,
  VerificationPhase,
  VerifierEvent
} from 'matrix-js-sdk/lib/crypto-api'

import { MatrixVerification } from './MatrixVerification'

interface Sas {
  emoji?: [string, string][]
  decimal?: [number, number, number]
}

function showSas(sas: Sas | null): Promise<MatrixVerification> {
  const callbacks = new Map<string, (arg: unknown) => void>()
  const verifier = {
    hasBeenCancelled: false,
    once: (event: string, listener: (arg: unknown) => void) => {
      callbacks.set(event, listener)
    },
    verify: () => new Promise<void>(() => undefined)
  }
  const request = {
    phase: VerificationPhase.Started,
    verifier,
    isSelfVerification: true,
    initiatedByMe: false,
    otherUserId: '@a:localhost',
    on: () => undefined,
    off: () => undefined,
    otherPartySupportsMethod: () => false
  }
  const handlers = new Map<string, (arg: unknown) => void>()
  const client = {
    on: (event: string, handler: (arg: unknown) => void) => {
      handlers.set(event, handler)
    },
    getCrypto: () => undefined,
    getUserId: () => '@a:localhost'
  } as Partial<MatrixClient> as MatrixClient
  const verification = new MatrixVerification(client, () => Promise.resolve())
  handlers.get(CryptoEvent.VerificationRequestReceived)?.(request)
  if (sas) callbacks.get(VerifierEvent.ShowSas)?.({ sas })
  return Promise.resolve(verification)
}

describe('MatrixVerification, the SAS the other device chose', () => {
  it('compares the three numbers when only the decimal SAS was negotiated', async () => {
    const verification = await showSas({ decimal: [8895, 8711, 4845] })

    expect(await verification.fetchVerification()).toEqual({
      phase: 'comparing',
      emojis: [],
      decimals: [8895, 8711, 4845],
      qrCode: null
    })
  })

  it('still compares the emojis when the emoji SAS was negotiated', async () => {
    const verification = await showSas({
      emoji: [
        ['🐶', 'Dog'],
        ['🔑', 'Key']
      ]
    })

    const state = await verification.fetchVerification()

    expect(state).toMatchObject({
      phase: 'comparing',
      emojis: [
        { symbol: '🐶', name: 'Dog' },
        { symbol: '🔑', name: 'Key' }
      ]
    })
    expect(state?.decimals).toBeUndefined()
  })

  it('waits while the SDK shows neither', async () => {
    const verification = await showSas({})

    expect(await verification.fetchVerification()).toMatchObject({
      phase: 'waiting',
      emojis: []
    })
  })

  it('waits while the SDK has shown no SAS yet', async () => {
    const verification = await showSas(null)

    expect(await verification.fetchVerification()).toMatchObject({
      phase: 'waiting'
    })
  })
})
