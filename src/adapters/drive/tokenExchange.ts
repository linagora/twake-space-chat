import { SdkAuthError, type Sdk } from '@linagora/twake-sdk'

/** The stack refused the exchange: its status, never the ID token. */
export class TokenExchangeError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`token_exchange ${String(status)}`)
    this.name = 'TokenExchangeError'
    this.status = status
  }

  /** 400 « invalid token »: a new ID token may be accepted. */
  isInvalidToken(): boolean {
    return this.status === 400
  }
}

/**
 * `sdk.login`; a refusal becomes a `TokenExchangeError` with its status alone:
 * twake-sdk's `SdkAuthError` keeps only the status, not the server's text.
 */
async function exchange(sdk: Sdk, idToken: string): Promise<void> {
  try {
    await sdk.login(idToken)
  } catch (error: unknown) {
    throw error instanceof SdkAuthError
      ? new TokenExchangeError(error.status)
      : error
  }
}

/** The ID token of the SSO, renewed first (hidden frame, D892) when asked. */
async function idTokenOf(sso: Sso, renew: boolean): Promise<string> {
  if (renew) await sso.startLoginSilently()
  const idToken = sso.getIdToken()
  if (!idToken) throw new Error('not_signed_in')
  return idToken
}

const isInvalid = (error: unknown): boolean =>
  error instanceof TokenExchangeError && error.isInvalidToken()

interface Sso {
  getIdToken: () => string | null
  startLoginSilently: () => Promise<void>
}

/**
 * Exchanges the ID token; refused as invalid (400), the ID token is renewed
 * silently and exchanged once more. `refused` keeps the token the stack
 * refused twice: the next exchange renews it first instead of replaying it.
 */
export async function exchangeRenewing(
  sdk: Sdk,
  sso: Sso,
  refused: { token: string | null }
): Promise<void> {
  const current = sso.getIdToken()
  let idToken = await idTokenOf(
    sso,
    current !== null && current === refused.token
  )
  try {
    await exchange(sdk, idToken)
  } catch (error: unknown) {
    if (!isInvalid(error)) throw error
    idToken = await idTokenOf(sso, true)
    try {
      await exchange(sdk, idToken)
    } catch (again: unknown) {
      if (isInvalid(again)) refused.token = idToken
      throw again
    }
  }
}
