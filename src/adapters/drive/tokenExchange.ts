import type { Sdk } from '@linagora/twake-sdk'

/** The stack refused the exchange: its status and short text, never the ID token. */
export class TokenExchangeError extends Error {
  readonly status: number

  constructor(status: number, text: string) {
    super(`token_exchange ${String(status)}${text ? `: ${text}` : ''}`)
    this.name = 'TokenExchangeError'
    this.status = status
  }

  /** 400 « invalid token »: a new ID token may be accepted. */
  isInvalidToken(): boolean {
    return this.status === 400
  }
}

const isExchange = (input: unknown): boolean =>
  String(input).endsWith('/auth/token_exchange')

/** The short `error` the stack gives, as text; empty when it gives none. */
async function shortText(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown }
    return typeof body.error === 'string' ? body.error.slice(0, 100) : ''
    // eslint-disable-next-line no-restricted-syntax -- expected: a body that is no JSON gives no text
  } catch {
    return ''
  }
}

/**
 * `sdk.login`, which keeps only the status of a refusal: while it runs, the
 * body of a refused exchange is read here, since the SDK does not use it.
 */
async function exchange(sdk: Sdk, idToken: string): Promise<void> {
  const real = globalThis.fetch
  const refusals: TokenExchangeError[] = []
  globalThis.fetch = async (input, init) => {
    const response = await real(input, init)
    if (!response.ok && isExchange(input)) {
      refusals.push(
        new TokenExchangeError(response.status, await shortText(response))
      )
    }
    return response
  }
  try {
    await sdk.login(idToken)
  } catch (error: unknown) {
    throw refusals[0] ?? error
  } finally {
    globalThis.fetch = real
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
