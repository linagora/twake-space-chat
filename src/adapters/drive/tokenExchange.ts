import { SdkAuthError, type Sdk } from '@linagora/twake-sdk'

export class TokenExchangeError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`token_exchange ${String(status)}`)
    this.name = 'TokenExchangeError'
    this.status = status
  }

  isInvalidToken(): boolean {
    return this.status === 400
  }
}

async function exchange(sdk: Sdk, idToken: string): Promise<void> {
  try {
    await sdk.login(idToken)
  } catch (error: unknown) {
    throw error instanceof SdkAuthError
      ? new TokenExchangeError(error.status)
      : error
  }
}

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
